// Someone else's list: reserve wishes, see who gets what. The owner never receives any of this.
import { h, icon, busy, toast, confirmSheet, safeUrl, hostOf, avatar, toneOf } from '../ui.js';
import { bow, wrapping, markWrapped, justWrapped } from '../gift.js';
import { state, person, nameOf, reservationOf, unreadCount, messagesOf, actions, potOfWish, caresFor, isBought } from '../store.js';
import { careLine } from './care.js';
import { wishCover } from '../images.js';
import { openGallery } from '../gallery.js';
import { chatAbout, focusPendingWish } from '../nav.js';
import { celebrate } from '../fx.js';
import { shownPrice } from '../price.js';
import { wishSection, showAllWishes, isSlim, slimRow, wishNo, detailTitle } from '../listbar.js';
import { arrange, tally, groupState } from '../orview.js';
import { snippet, messageText } from './chatparts.js';
import { ideasSection } from './ideas.js';
import { wishPotBlock, potLoss } from './pot.js';
import { trSwitch } from '../trview.js';
import { t, tn } from '../i18n.js';

export function renderList(ownerId) {
  const owner = person(ownerId);
  if (!owner) return notFound();
  const all = state.wishes.filter((w) => w.owner_id === ownerId);
  const open = all.filter((w) => !w.deleted_at && !w.gifted_at);
  const deletedMine = all.filter((w) => w.deleted_at && !w.gifted_at && reservationOf(w.id)?.reserved_by === state.me.id);
  const gifted = all.filter((w) => w.gifted_at);
  const { taken, total } = tally(arrange(open), (w) => Boolean(reservationOf(w.id))); // an or-group counts once
  if (focusPendingWish()) showAllWishes(ownerId);

  return h('div', { class: `page desk-list ${toneOf(owner.display_name)}` },
    listHeader(owner, 'wishes'),
    careLine(owner),
    h('p', { class: 'secret-note' }, icon('lock'),
      t('{name} sieht nicht, was hier besorgt wird, und auch nicht den Chat.', { name: owner.display_name })),
    total === 1 ? h('div', { class: 'summary' }, // with more the numbers are in the filter
      h('span', null, tn(total, '{taken} von {total} Wunsch schon vergeben', '{taken} von {total} Wünschen schon vergeben', { taken, total })),
      h('span', { class: 'progress', 'aria-hidden': 'true' },
        h('span', { style: `--p:${Math.round((taken / total) * 100)}%` }))) : null,
    deletedMine.length ? h('ul', { class: 'cards' }, deletedMine.map((w) => deletedCard(w, owner))) : null,
    open.length
      ? wishSection(open, (list, no) => list.map((w) => giverWishCard(w, no(w))),
        { key: ownerId, detail: giverDetail, groupHead: giverGroupHead, filter: { who: (w) => reservationOf(w.id)?.reserved_by, me: state.me.id } })
      : h('div', { class: 'empty' },
        h('p', { class: 'empty-title' }, t('{name} hat noch keine Wünsche eingetragen.', { name: owner.display_name })),
        h('p', null, t('Ihr könnt im Chat schon mal Ideen sammeln.'))),
    gifted.length ? h('details', { class: 'gifted' },
      h('summary', null, t('Schon verschenkt ({count})', { count: gifted.length })),
      h('ul', { class: 'cards' }, gifted.map(giftedCard))) : null,
    ideasSection(owner));
}

// face: instead of the picture, e.g. the photo button on the list of a child I look after (025)
export function listHeader(owner, active, face = null) {
  const unread = unreadCount(owner.id);
  return h('header', { class: 'page-head' },
    h('a', { class: 'back', href: '#/' }, icon('back'), t('Übersicht')),
    h('div', { class: 'title-row' }, face || avatar(owner.display_name, 'big', owner.photo_path), h('h1', null, owner.display_name)),
    h('nav', { class: 'tabs', 'aria-label': t('Ansicht') },
      // a child I look after (025): "Pflegen" edits the list, "Wünsche" shows it as the givers see it
      caresFor(owner.id) ? h('a', { class: `tab ${active === 'care' ? 'active' : ''}`, href: `#/p/${owner.id}/pflegen` },
        icon('pen'), t('Pflegen')) : null,
      h('a', { class: `tab ${active === 'wishes' ? 'active' : ''}`, href: `#/p/${owner.id}` }, icon('gift'), t('Wünsche')),
      h('a', { class: `tab ${active === 'chat' ? 'active' : ''}`, href: `#/p/${owner.id}/chat` }, icon('chat'), 'Chat',
        unread ? h('span', { class: 'badge' }, String(unread)) : null)));
}

// Above an or-group: whether one of them is being got already, and by whom. Only those who give see this.
function giverGroupHead(wishes) {
  const now = groupState(wishes.map((w) => reservationOf(w.id)?.reserved_by), state.me.id);
  const text = now.kind === 'free' ? t('noch keins vergeben')
    : now.count > 1 ? now.mine ? t('{count} davon sind vergeben, eins von dir', { count: now.count }) : t('{count} davon sind vergeben', { count: now.count })
      : now.mine ? t('Du besorgst eins davon') : t('{name} besorgt eins davon', { name: nameOf(now.other) });
  return h('span', { class: `or-state ${now.kind}` }, text);
}

function wishInfo(wish, n = 0) {
  return [
    wishCover(wish, openGallery),
    h('div', { class: 'wish-title' }, n ? wishNo(n) : null, wish.favorite ? h('span', { class: 'fav', title: t('Herzenswunsch') }, '★') : null,
      wish.title),
    wish.price ? h('div', { class: 'wish-price' }, shownPrice(wish.price)) : null,
    wishMore(wish),
  ];
}

function wishMore(wish) {
  const url = safeUrl(wish.url);
  return [
    wish.note ? h('p', { class: 'wish-note' }, wish.note) : null,
    trSwitch('wishes', wish),
    url ? h('a', { class: 'btn ghost small', href: url, target: '_blank', rel: 'noopener noreferrer' },
      icon('link'), hostOf(url)) : null,
  ];
}

const askedFor = new Set(); // reservations with an open question, or just being given back: one tap more changes nothing

// "Doch nicht": asks first, and gives back only what the question was about. The lists may have been redrawn meanwhile.
async function giveBack(wish, res, button) {
  if (askedFor.has(res.id)) return;
  askedFor.add(res.id);
  try {
    const ok = await confirmSheet(t('Doch nicht besorgen?'),
      t('Der Wunsch „{title}“ ist dann wieder frei, und andere können ihn besorgen.', { title: wish.title }) + potLoss(potOfWish(wish.id)) + boughtNote(res),
      t('Ja, wieder freigeben'), false, true);
    focusAfterQuestion(wish, button);
    if (!ok) return;
    const now = state.wishes.find((w) => w.id === wish.id);
    if (reservationOf(wish.id)?.id !== res.id) { toast(t('Das hat sich schon erledigt.')); return; }
    if (!now || now.deleted_at || now.gifted_at) { toast(t('Hier hat sich gerade etwas geändert. Bitte schau nochmal.')); return; }
    await busy(button, async () => {
      await actions.release(res.id);
      toast(t('Wieder freigegeben'));
    });
  } finally {
    askedFor.delete(res.id);
  }
}

// On my shopping list already ticked off as bought (027): say so before it is given back, the tick goes with it.
const boughtNote = (res) => (isBought({ reservation_id: res.id }) ? t(' Auf deiner Einkaufsliste ist es schon als gekauft abgehakt.') : '');

// Back to the button that asked, or, if the list is a new one by now, to its successor or the row of the wish.
function focusAfterQuestion(wish, button) {
  if (matchMedia('(pointer: coarse)').matches) return;
  const again = button.isConnected ? button : document.querySelector(`[data-release="${CSS.escape(wish.id)}"]`)
    || document.getElementById(`w-${wish.id}`)?.querySelector('.slim-row');
  again?.focus({ preventScroll: true });
}

// Status with its buttons, and the way to the chat: the same on a card, in an unfolded row and on the right of a wide screen.
function giverParts(wish) {
  const res = reservationOf(wish.id);
  const mine = res?.reserved_by === state.me.id;
  let status;
  if (!res) {
    const btn = h('button', { class: 'btn primary', type: 'button' }, icon('gift'), t('Ich besorge das'));
    btn.addEventListener('click', () => busy(btn, async () => {
      const spot = btn.getBoundingClientRect();
      markWrapped(wish.id);
      await actions.reserve(wish.id);
      celebrate(spot);
      toast(t('Eingetragen. Die anderen sehen jetzt, dass du das besorgst.'));
    }));
    status = h('div', { class: 'status free' }, h('span', { class: 'pill free' }, t('noch frei')), btn);
  } else if (mine) {
    const release = h('button', { class: 'btn ghost small', type: 'button', 'data-release': wish.id }, t('Doch nicht'));
    release.addEventListener('click', () => giveBack(wish, res, release));
    const done = h('button', { class: 'btn ghost small', type: 'button' }, icon('check'), t('Ist verschenkt'));
    done.addEventListener('click', async () => {
      const ok = await confirmSheet(t('Schon übergeben?'),
        t('Erst antippen, wenn das Geschenk übergeben ist. Dann verschwindet der Wunsch von der Liste.'),
        t('Ja, ist verschenkt'));
      if (ok) busy(done, () => actions.setGifted(wish.id, true));
    });
    status = h('div', { class: 'status mine' }, h('span', { class: 'pill mine' }, icon('gift'), t('Du besorgst das')),
      h('div', { class: 'row' }, release, done));
  } else {
    status = h('div', { class: 'status taken' }, h('span', { class: 'pill taken' }, icon('check'),
      t('vergeben · {name}', { name: nameOf(res.reserved_by) })), bow('grey'));
  }
  const pot = wishPotBlock(wish, res); // shared costs (017), inside the status so every view of a wish shows them
  if (pot) status.append(pot);
  const talk = state.messages.filter((m) => m.wish_id === wish.id).length;
  const chat = h('button', { class: 'btn ghost small chat-about', type: 'button',
    onClick: () => chatAbout(wish.owner_id, wish.id) }, icon('chat'), talk ? t('Im Chat ({count})', { count: talk }) : t('Im Chat besprechen'));
  return { res, mine, status, chat };
}

function giverWishCard(wish, n) {
  const { res, mine, status, chat } = giverParts(wish);
  const statusClass = res ? (mine ? 'is-mine st-mine' : 'is-taken st-taken') : 'st-free';
  const props = { class: `card wish ${statusClass}${mine && justWrapped(wish.id) ? ' just-wrapped' : ''}`, id: `w-${wish.id}` };
  if (!isSlim()) return h('li', props, h('div', { class: 'wish-body' }, wishInfo(wish, n), status, chat), mine ? wrapping({ tag: true }) : null);
  const short = !res ? { kind: 'free', text: t('noch frei') } : mine ? { kind: 'mine', text: t('besorgst du') }
    : { kind: 'taken', text: `✓ ${t('vergeben · {name}', { name: nameOf(res.reserved_by) })}` };
  return slimRow(wish, n, { status: short, body: () => [wishCover(wish, openGallery), wishMore(wish), status, chat],
    props: { ...props, class: statusClass } });
}

// Wide screen: the chosen wish on the right, with what was said last.
function giverDetail(wish, n) {
  const { status, chat } = giverParts(wish);
  const talk = messagesOf(wish.owner_id).slice(-4);
  return [wishCover(wish, openGallery),
    h('div', { class: 'detail-text' }, detailTitle(wish, n),
      wish.price ? h('div', { class: 'wish-price' }, shownPrice(wish.price)) : null, wishMore(wish), status, chat),
    h('div', { class: 'detail-talk' },
      h('h3', null, t('Im Chat zur Liste von {name}', { name: nameOf(wish.owner_id) })),
      talk.length ? talk.map((m) => h('p', null, h('strong', null, `${nameOf(m.author_id)}: `), snippet(messageText(m), 140)))
        : h('p', { class: 'muted' }, t('Noch keine Nachrichten.')),
      h('a', { class: 'btn ghost small', href: `#/p/${wish.owner_id}/chat` }, t('Zum Chat')))];
}

function deletedCard(wish, owner) {
  const res = reservationOf(wish.id);
  const release = h('button', { class: 'btn ghost small', type: 'button' }, t('Freigeben'));
  release.addEventListener('click', async () => {
    const loss = potLoss(potOfWish(wish.id)) + boughtNote(res); // only ask when shared costs or the tick would go with it
    if (loss && !(await confirmSheet(t('Freigeben?'), loss.trim(), t('Ja, freigeben'), false, true))) return;
    busy(release, () => actions.release(res.id));
  });
  const done = h('button', { class: 'btn ghost small', type: 'button' }, icon('check'), t('Habe ich trotzdem'));
  done.addEventListener('click', () => busy(done, () => actions.setGifted(wish.id, true)));
  return h('li', { class: 'card wish warn', id: `w-${wish.id}` },
    h('div', { class: 'wish-body' },
      h('p', { class: 'warn-text' }, t('{name} hat diesen Wunsch gelöscht, du hattest ihn reserviert.', { name: owner.display_name })),
      wishInfo(wish),
      h('div', { class: 'row' }, release, done)));
}

function giftedCard(wish) {
  const res = reservationOf(wish.id);
  const mine = res?.reserved_by === state.me.id;
  let undo = null;
  if (mine) {
    undo = h('button', { class: 'btn ghost small', type: 'button' }, t('Rückgängig'));
    undo.addEventListener('click', () => busy(undo, () => actions.setGifted(wish.id, false)));
  }
  return h('li', { class: 'card wish gifted-card', id: `w-${wish.id}` },
    h('div', { class: 'wish-body' },
      h('div', { class: 'wish-title' }, wish.title),
      h('div', { class: 'muted' }, res ? t('verschenkt von {name}', { name: nameOf(res.reserved_by) }) : t('verschenkt')),
      wishPotBlock(wish, res),
      undo));
}

export function notFound() {
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' }, h('a', { class: 'back', href: '#/' }, icon('back'), t('Übersicht'))),
    h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, t('Diese Liste gibt es hier nicht.'))));
}
