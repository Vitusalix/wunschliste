// Gift ideas on someone else's list, below their wishes: noted by the others of a circle, never shown to the
// person themselves (016_gifts.sql). Who noted an idea changes or deletes it; anyone else of the circle can get it.
import { h, icon, busy, toast, confirmSheet, safeUrl, hostOf } from '../ui.js';
import { state, nameOf, giftsFor, sharedCircles, actions, potOfGift } from '../store.js';
import { wishCover } from '../images.js';
import { openGallery } from '../gallery.js';
import { shownPrice } from '../price.js';
import { openIdeaForm } from './ideaform.js';
import { giftPotBlock, potLoss } from './pot.js';
import { trSwitch } from '../trview.js';

export function ideasSection(owner) {
  const circles = sharedCircles(owner.id);
  if (!circles.length) return null;
  const all = giftsFor(owner.id);
  const open = all.filter((g) => !g.gifted_at);
  const given = all.filter((g) => g.gifted_at);
  const circleName = circles.length > 1 ? (g) => state.circles.find((c) => c.id === g.circle_id)?.name : () => null;
  return h('section', { class: 'ideas', 'aria-labelledby': 'ideas-title' },
    h('h2', { class: 'ideas-title', id: 'ideas-title' }, 'Ideen'),
    h('p', { class: 'secret-note ideas-note' }, icon('lock'),
      open.length || given.length
        ? `Geschenkideen von euch. ${owner.display_name} sieht sie nie.`
        : `Noch keine Ideen. Was ${owner.display_name} sich nicht selbst wünscht, aber freuen würde: hier eintragen. ${owner.display_name} sieht es nie.`),
    open.length ? h('ul', { class: 'cards' }, open.map((g) => ideaCard(g, owner, circleName(g)))) : null,
    h('button', { class: 'btn ghost add-idea', type: 'button', onClick: () => openIdeaForm(owner) },
      icon('plus'), `Idee für ${owner.display_name}`),
    given.length ? h('details', { class: 'gifted' },
      h('summary', null, `Ideen schon verschenkt (${given.length})`),
      h('ul', { class: 'cards' }, given.map(givenCard))) : null);
}

function ideaCard(gift, owner, circle) {
  const me = state.me.id;
  const mine = gift.buyer_id === me;
  let status;
  if (!gift.buyer_id) {
    const buy = h('button', { class: 'btn primary', type: 'button' }, icon('gift'), 'Ich besorge das');
    buy.addEventListener('click', () => busy(buy, async () => {
      await actions.buyGift(gift.id, true);
      toast('Eingetragen. Die anderen sehen jetzt, dass du das besorgst.');
    }));
    status = h('div', { class: 'status free' }, h('span', { class: 'pill free' }, 'noch frei'), buy);
  } else if (mine) {
    const back = h('button', { class: 'btn ghost small', type: 'button' }, 'Doch nicht');
    back.addEventListener('click', async () => {
      const ok = await confirmSheet('Doch nicht besorgen?', `Die Idee „${gift.title}“ ist dann wieder frei.${potLoss(potOfGift(gift.id))}`,
        'Ja, wieder freigeben', false, true);
      if (ok) busy(back, () => actions.buyGift(gift.id, false));
    });
    const done = h('button', { class: 'btn ghost small', type: 'button' }, icon('check'), 'Ist verschenkt');
    done.addEventListener('click', async () => {
      const ok = await confirmSheet('Schon übergeben?', 'Erst antippen, wenn das Geschenk übergeben ist.', 'Ja, ist verschenkt');
      if (ok) busy(done, () => actions.giftGiven(gift.id, true));
    });
    status = h('div', { class: 'status mine' }, h('span', { class: 'pill mine' }, icon('gift'), 'Du besorgst das'),
      h('div', { class: 'row' }, back, done));
  } else {
    status = h('div', { class: 'status taken' }, h('span', { class: 'pill taken' }, icon('check'), `${nameOf(gift.buyer_id)} besorgt das`));
  }
  const url = safeUrl(gift.url);
  const by = gift.created_by === me ? 'Deine Idee' : `Idee von ${nameOf(gift.created_by)}`;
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
  const edit = h('button', { class: 'btn ghost small', type: 'button', onClick: () => openIdeaForm(owner, gift) }, 'Bearbeiten');
  const remove = h('button', { class: 'btn danger-ghost small', type: 'button' }, 'Löschen');
  remove.addEventListener('click', async () => {
    const buyer = gift.buyer_id && gift.buyer_id !== state.me.id ? ` ${nameOf(gift.buyer_id)} besorgt sie gerade.` : '';
    const ok = await confirmSheet('Idee löschen?', `„${gift.title}“ ist dann für alle weg.${buyer}${potLoss(potOfGift(gift.id))}`,
      'Löschen', true, true);
    if (ok) busy(remove, async () => { await actions.deleteGift(gift.id); toast('Idee gelöscht'); });
  });
  return h('div', { class: 'row idea-own' }, edit, remove);
}

function givenCard(gift) {
  const mine = gift.buyer_id === state.me.id;
  let undo = null;
  if (mine) {
    undo = h('button', { class: 'btn ghost small', type: 'button' }, 'Rückgängig');
    undo.addEventListener('click', () => busy(undo, () => actions.giftGiven(gift.id, false)));
  }
  return h('li', { class: 'card wish gifted-card', id: `g-${gift.id}` },
    h('div', { class: 'wish-body' },
      h('div', { class: 'wish-title' }, gift.title),
      h('div', { class: 'muted' }, gift.buyer_id ? `verschenkt von ${nameOf(gift.buyer_id)}` : 'verschenkt'),
      giftPotBlock(gift),
      undo));
}
