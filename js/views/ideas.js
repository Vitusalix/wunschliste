// Gift ideas on someone else's list, below their wishes: noted by the others of a circle, never shown to the
// person themselves (016_gifts.sql). Who noted an idea changes or deletes it; anyone else of the circle can get it.
import { h, icon, busy, toast, confirmSheet, safeUrl, hostOf } from '../ui.js';
import { state, nameOf, giftsFor, sharedCircles, actions, potOfGift, isBought } from '../store.js';
import { wishCover } from '../images.js';
import { openGallery } from '../gallery.js';
import { shownPrice } from '../price.js';
import { openIdeaForm } from './ideaform.js';
import { giftPotBlock, potLoss } from './pot.js';
import { trSwitch } from '../trview.js';
import { t } from '../i18n.js';

export function ideasSection(owner) {
  const circles = sharedCircles(owner.id);
  if (!circles.length) return null;
  const all = giftsFor(owner.id);
  const open = all.filter((g) => !g.gifted_at);
  const given = all.filter((g) => g.gifted_at);
  const circleName = circles.length > 1 ? (g) => state.circles.find((c) => c.id === g.circle_id)?.name : () => null;
  return h('section', { class: 'ideas', 'aria-labelledby': 'ideas-title' },
    h('h2', { class: 'ideas-title', id: 'ideas-title' }, t('Ideen')),
    h('p', { class: 'secret-note ideas-note' }, icon('lock'),
      open.length || given.length
        ? t('Geschenkideen von euch. {name} sieht sie nie.', { name: owner.display_name })
        : t('Noch keine Ideen. Was {name} sich nicht selbst wünscht, aber freuen würde: hier eintragen. {name} sieht es nie.', { name: owner.display_name })),
    open.length ? h('ul', { class: 'cards' }, open.map((g) => ideaCard(g, owner, circleName(g)))) : null,
    h('button', { class: 'btn ghost add-idea', type: 'button', onClick: () => openIdeaForm(owner) },
      icon('plus'), t('Idee für {name}', { name: owner.display_name })),
    given.length ? h('details', { class: 'gifted' },
      h('summary', null, t('Ideen schon verschenkt ({n})', { n: given.length })),
      h('ul', { class: 'cards' }, given.map(givenCard))) : null);
}

function ideaCard(gift, owner, circle) {
  const me = state.me.id;
  const mine = gift.buyer_id === me;
  let status;
  if (!gift.buyer_id) {
    const buy = h('button', { class: 'btn primary', type: 'button' }, icon('gift'), t('Ich besorge das'));
    buy.addEventListener('click', () => busy(buy, async () => {
      await actions.buyGift(gift.id, true);
      toast(t('Eingetragen. Die anderen sehen jetzt, dass du das besorgst.'));
    }));
    status = h('div', { class: 'status free' }, h('span', { class: 'pill free' }, t('noch frei')), buy);
  } else if (mine) {
    const back = h('button', { class: 'btn ghost small', type: 'button' }, t('Doch nicht'));
    back.addEventListener('click', async () => {
      const ok = await confirmSheet(t('Doch nicht besorgen?'), t('Die Idee „{title}“ ist dann wieder frei.', { title: gift.title }) + potLoss(potOfGift(gift.id))
        + (isBought({ gift_id: gift.id }) ? t(' Auf deiner Einkaufsliste ist es schon als gekauft abgehakt.') : ''),
        t('Ja, wieder freigeben'), false, true);
      if (ok) busy(back, () => actions.buyGift(gift.id, false));
    });
    const done = h('button', { class: 'btn ghost small', type: 'button' }, icon('check'), t('Ist verschenkt'));
    done.addEventListener('click', async () => {
      const ok = await confirmSheet(t('Schon übergeben?'), t('Erst antippen, wenn das Geschenk übergeben ist.'), t('Ja, ist verschenkt'));
      if (ok) busy(done, () => actions.giftGiven(gift.id, true));
    });
    status = h('div', { class: 'status mine' }, h('span', { class: 'pill mine' }, icon('gift'), t('Du besorgst das')),
      h('div', { class: 'row' }, back, done));
  } else {
    status = h('div', { class: 'status taken' }, h('span', { class: 'pill taken' }, icon('check'), t('{name} besorgt das', { name: nameOf(gift.buyer_id) })));
  }
  const url = safeUrl(gift.url);
  const by = gift.created_by === me ? t('Deine Idee') : t('Idee von {name}', { name: nameOf(gift.created_by) });
  return h('li', { class: `card wish idea ${gift.buyer_id ? (mine ? 'st-mine' : 'st-taken') : 'st-free'}`, id: `g-${gift.id}` },
    h('div', { class: 'wish-body' },
      wishCover(gift, openGallery),
      h('div', { class: 'wish-title' }, gift.title),
      gift.price ? h('div', { class: 'wish-price' }, shownPrice(gift.price)) : null,
      gift.note ? h('p', { class: 'wish-note' }, gift.note) : null,
      trSwitch('gifts', gift),
      url ? h('a', { class: 'btn ghost small', href: url, target: '_blank', rel: 'noopener noreferrer' }, icon('link'), hostOf(url)) : null,
      h('p', { class: 'idea-by' }, circle ? `${by} · ${circle}` : by),
      status,
      giftPotBlock(gift),
      gift.created_by === me ? ownButtons(gift, owner) : null));
}

function ownButtons(gift, owner) {
  const edit = h('button', { class: 'btn ghost small', type: 'button', onClick: () => openIdeaForm(owner, gift) }, t('Bearbeiten'));
  const remove = h('button', { class: 'btn danger-ghost small', type: 'button' }, t('Löschen'));
  remove.addEventListener('click', async () => {
    const buyer = gift.buyer_id && gift.buyer_id !== state.me.id ? t(' {name} besorgt sie gerade.', { name: nameOf(gift.buyer_id) }) : '';
    const ok = await confirmSheet(t('Idee löschen?'), `${t('„{title}“ ist dann für alle weg.', { title: gift.title })}${buyer}${potLoss(potOfGift(gift.id))}`,
      t('Löschen'), true, true);
    if (ok) busy(remove, async () => { await actions.deleteGift(gift.id); toast(t('Idee gelöscht')); });
  });
  return h('div', { class: 'row idea-own' }, edit, remove);
}

function givenCard(gift) {
  const mine = gift.buyer_id === state.me.id;
  let undo = null;
  if (mine) {
    undo = h('button', { class: 'btn ghost small', type: 'button' }, t('Rückgängig'));
    undo.addEventListener('click', () => busy(undo, () => actions.giftGiven(gift.id, false)));
  }
  return h('li', { class: 'card wish gifted-card', id: `g-${gift.id}` },
    h('div', { class: 'wish-body' },
      h('div', { class: 'wish-title' }, gift.title),
      h('div', { class: 'muted' }, gift.buyer_id ? t('verschenkt von {name}', { name: nameOf(gift.buyer_id) }) : t('verschenkt')),
      giftPotBlock(gift),
      undo));
}
