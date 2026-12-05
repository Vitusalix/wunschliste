// Someone else's list: reserve wishes, see who gets what. The owner never receives any of this.
import { h, icon, busy, toast, confirmSheet, safeUrl, hostOf, avatar, toneOf } from '../ui.js';
import { bow, wrapping, markWrapped, justWrapped } from '../gift.js';
import { state, person, nameOf, reservationOf, unreadCount, messagesOf, actions, potOfWish } from '../store.js';
import { wishCover } from '../images.js';
import { openGallery } from '../gallery.js';
import { chatAbout, focusPendingWish } from '../nav.js';
import { celebrate } from '../fx.js';
import { shownPrice } from '../price.js';
import { wishSection, isSlim, slimRow, wishNo, detailTitle } from '../listbar.js';
import { arrange, tally, groupState } from '../orview.js';
import { snippet } from './chatparts.js';
import { ideasSection } from './ideas.js';
import { wishPotBlock, potLoss } from './pot.js';
import { trSwitch } from '../trview.js';

export function renderList(ownerId) {
  const owner = person(ownerId);
  if (!owner) return notFound();
  const all = state.wishes.filter((w) => w.owner_id === ownerId);
  const open = all.filter((w) => !w.deleted_at && !w.gifted_at);
  const deletedMine = all.filter((w) => w.deleted_at && !w.gifted_at && reservationOf(w.id)?.reserved_by === state.me.id);
  const gifted = all.filter((w) => w.gifted_at);
  const { taken, total } = tally(arrange(open), (w) => Boolean(reservationOf(w.id))); // an or-group counts once
  focusPendingWish();

  return h('div', { class: `page desk-list ${toneOf(owner.display_name)}` },
    listHeader(owner, 'wishes'),
    h('p', { class: 'secret-note' }, icon('lock'),
      `${owner.display_name} sieht nicht, was hier besorgt wird, und auch nicht den Chat.`),
    open.length ? h('div', { class: 'summary' },
      h('span', null, `${taken} von ${total} ${total === 1 ? 'Wunsch' : 'Wünschen'} schon vergeben`),
      h('span', { class: 'progress', 'aria-hidden': 'true' },
        h('span', { style: `--p:${Math.round((taken / total) * 100)}%` }))) : null,
    deletedMine.length ? h('ul', { class: 'cards' }, deletedMine.map((w) => deletedCard(w, owner))) : null,
    open.length
      ? wishSection(open, (list) => list.map((w, i) => giverWishCard(w, i + 1)),
        { key: ownerId, detail: giverDetail, groupHead: giverGroupHead })
      : h('div', { class: 'empty' },
        h('p', { class: 'empty-title' }, `${owner.display_name} hat noch keine Wünsche eingetragen.`),
        h('p', null, 'Ihr könnt im Chat schon mal Ideen sammeln.')),
    gifted.length ? h('details', { class: 'gifted' },
      h('summary', null, `Schon verschenkt (${gifted.length})`),
      h('ul', { class: 'cards' }, gifted.map(giftedCard))) : null,
    ideasSection(owner));
}

export function listHeader(owner, active) {
  const unread = unreadCount(owner.id);
  return h('header', { class: 'page-head' },
    h('a', { class: 'back', href: '#/' }, icon('back'), 'Übersicht'),
    h('div', { class: 'title-row' }, avatar(owner.display_name, 'big', owner.photo_path), h('h1', null, owner.display_name)),
    h('nav', { class: 'tabs', 'aria-label': 'Ansicht' },
      h('a', { class: `tab ${active === 'wishes' ? 'active' : ''}`, href: `#/p/${owner.id}` }, icon('gift'), 'Wünsche'),
      h('a', { class: `tab ${active === 'chat' ? 'active' : ''}`, href: `#/p/${owner.id}/chat` }, icon('chat'), 'Chat',
        unread ? h('span', { class: 'badge' }, String(unread)) : null)));
}

// Above an or-group: whether one of them is being got already, and by whom. Only those who give see this.
function giverGroupHead(wishes) {
  const now = groupState(wishes.map((w) => reservationOf(w.id)?.reserved_by), state.me.id);
  const text = now.kind === 'free' ? 'noch keins vergeben'
    : now.count > 1 ? `${now.count} davon sind vergeben${now.mine ? ', eins von dir' : ''}`
      : now.mine ? 'Du besorgst eins davon' : `${nameOf(now.other)} besorgt eins davon`;
  return h('span', { class: `or-state ${now.kind}` }, text);
}

function wishInfo(wish, n = 0) {
  return [
    wishCover(wish, openGallery),
    h('div', { class: 'wish-title' }, n ? wishNo(n) : null, wish.favorite ? h('span', { class: 'fav', title: 'Herzenswunsch' }, '★') : null,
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
    const ok = await confirmSheet('Doch nicht besorgen?',
      `Der Wunsch „${wish.title}“ ist dann wieder frei, und andere können ihn besorgen.${potLoss(potOfWish(wish.id))}`,
      'Ja, wieder freigeben', false, true);
    focusAfterQuestion(wish, button);
    if (!ok) return;
    const now = state.wishes.find((w) => w.id === wish.id);
    if (reservationOf(wish.id)?.id !== res.id) { toast('Das hat sich schon erledigt.'); return; }
    if (!now || now.deleted_at || now.gifted_at) { toast('Hier hat sich gerade etwas geändert. Bitte schau nochmal.'); return; }
    await busy(button, async () => {
      await actions.release(res.id);
      toast('Wieder freigegeben');
    });
  } finally {
    askedFor.delete(res.id);
  }
}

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
    const btn = h('button', { class: 'btn primary', type: 'button' }, icon('gift'), 'Ich besorge das');
    btn.addEventListener('click', () => busy(btn, async () => {
      const spot = btn.getBoundingClientRect();
      markWrapped(wish.id);
      await actions.reserve(wish.id);
      celebrate(spot);
      toast('Eingetragen. Die anderen sehen jetzt, dass du das besorgst.');
    }));
    status = h('div', { class: 'status free' }, h('span', { class: 'pill free' }, 'noch frei'), btn);
  } else if (mine) {
    const release = h('button', { class: 'btn ghost small', type: 'button', 'data-release': wish.id }, 'Doch nicht');
    release.addEventListener('click', () => giveBack(wish, res, release));
    const done = h('button', { class: 'btn ghost small', type: 'button' }, icon('check'), 'Ist verschenkt');
    done.addEventListener('click', async () => {
      const ok = await confirmSheet('Schon übergeben?',
        'Erst antippen, wenn das Geschenk übergeben ist. Dann verschwindet der Wunsch von der Liste.',
        'Ja, ist verschenkt');
      if (ok) busy(done, () => actions.setGifted(wish.id, true));
    });
    status = h('div', { class: 'status mine' }, h('span', { class: 'pill mine' }, icon('gift'), 'Du besorgst das'),
      h('div', { class: 'row' }, release, done));
  } else {
    status = h('div', { class: 'status taken' }, h('span', { class: 'pill taken' }, icon('check'),
      `${nameOf(res.reserved_by)} besorgt das`), bow('grey'));
  }
  const pot = wishPotBlock(wish, res); // shared costs (017), inside the status so every view of a wish shows them
  if (pot) status.append(pot);
  const talk = state.messages.filter((m) => m.wish_id === wish.id).length;
  const chat = h('button', { class: 'btn ghost small chat-about', type: 'button',
    onClick: () => chatAbout(wish.owner_id, wish.id) }, icon('chat'), talk ? `Im Chat (${talk})` : 'Im Chat besprechen');
  return { res, mine, status, chat };
}

function giverWishCard(wish, n) {
  const { res, mine, status, chat } = giverParts(wish);
  const statusClass = res ? (mine ? 'is-mine st-mine' : 'is-taken st-taken') : 'st-free';
  const props = { class: `card wish ${statusClass}${mine && justWrapped(wish.id) ? ' just-wrapped' : ''}`, id: `w-${wish.id}` };
  if (!isSlim()) return h('li', props, h('div', { class: 'wish-body' }, wishInfo(wish, n), status, chat), mine ? wrapping({ tag: true }) : null);
  const short = !res ? { kind: 'free', text: 'noch frei' } : mine ? { kind: 'mine', text: 'besorgst du' }
    : { kind: 'taken', text: `besorgt ${nameOf(res.reserved_by)}` };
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
      h('h3', null, `Im Chat zur Liste von ${nameOf(wish.owner_id)}`),
      talk.length ? talk.map((m) => h('p', null, h('strong', null, `${nameOf(m.author_id)}: `), snippet(m.body, 140)))
        : h('p', { class: 'muted' }, 'Noch keine Nachrichten.'),
      h('a', { class: 'btn ghost small', href: `#/p/${wish.owner_id}/chat` }, 'Zum Chat'))];
}

function deletedCard(wish, owner) {
  const res = reservationOf(wish.id);
  const release = h('button', { class: 'btn ghost small', type: 'button' }, 'Freigeben');
  release.addEventListener('click', async () => {
    const loss = potLoss(potOfWish(wish.id)); // only ask when shared costs would go with it
    if (loss && !(await confirmSheet('Freigeben?', loss.trim(), 'Ja, freigeben', false, true))) return;
    busy(release, () => actions.release(res.id));
  });
  const done = h('button', { class: 'btn ghost small', type: 'button' }, icon('check'), 'Habe ich trotzdem');
  done.addEventListener('click', () => busy(done, () => actions.setGifted(wish.id, true)));
  return h('li', { class: 'card wish warn', id: `w-${wish.id}` },
    h('div', { class: 'wish-body' },
      h('p', { class: 'warn-text' }, `${owner.display_name} hat diesen Wunsch gelöscht, du hattest ihn reserviert.`),
      wishInfo(wish),
      h('div', { class: 'row' }, release, done)));
}

function giftedCard(wish) {
  const res = reservationOf(wish.id);
  const mine = res?.reserved_by === state.me.id;
  let undo = null;
  if (mine) {
    undo = h('button', { class: 'btn ghost small', type: 'button' }, 'Rückgängig');
    undo.addEventListener('click', () => busy(undo, () => actions.setGifted(wish.id, false)));
  }
  return h('li', { class: 'card wish gifted-card', id: `w-${wish.id}` },
    h('div', { class: 'wish-body' },
      h('div', { class: 'wish-title' }, wish.title),
      h('div', { class: 'muted' }, res ? `verschenkt von ${nameOf(res.reserved_by)}` : 'verschenkt'),
      wishPotBlock(wish, res),
      undo));
}

export function notFound() {
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' }, h('a', { class: 'back', href: '#/' }, icon('back'), 'Übersicht')),
    h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, 'Diese Liste gibt es hier nicht.')));
}
