// Shared costs on a card (017_costs.sql): who lays out, who gives how much, "Ich bin dabei". The payer (who gets the
// present) notes the total and edits who is in; everyone else can join or leave. The gifted person never sees any of it.
import { h, icon, sheet, field, busy, toast, confirmSheet } from '../ui.js';
import { state, nameOf, actions, potOfGift, potOfWish } from '../store.js';
import { splitPot, euro, parseCents } from '../split.js';
import { t, tn, lang } from '../i18n.js';

const lower = (id) => (id === state.me.id ? t('du') : nameOf(id));

// "Anna", "Anna und du", "Anna, Cara und du"
function names(ids) {
  const all = ids.map(lower);
  return all.length > 1 ? t('{list} und {last}', { list: all.slice(0, -1).join(', '), last: all[all.length - 1] }) : all[0] || '';
}
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// What everyone sees: "Ben legt aus · 60 € · Anna und Cara geben dazu, je 20 €"
export function potSummary(pot) {
  const { lines, part } = splitPot(pot);
  const payer = pot.payer_id === state.me.id ? t('Du legst aus') : t('{name} legt aus', { name: nameOf(pot.payer_id) });
  const parts = [payer, euro(pot.total_cents)];
  if (lines.length) {
    const ids = lines.map((l) => l.person_id);
    const equal = lines.every((l) => !l.fixed);
    let text;
    if (!equal) text = t('Dazu: {list}', { list: lines.map((l) => `${lower(l.person_id)} ${euro(l.cents)}`).join(', ') });
    else if (ids.length === 1 && ids[0] === state.me.id) text = t('Du gibst {amount} dazu', { amount: euro(part) });
    else text = capital(tn(ids.length, '{names} gibt {amount} dazu', '{names} geben dazu, je {amount}', { names: names(ids), amount: euro(part) }));
    parts.push(text);
  }
  return parts.join(' · ');
}

// For the question before giving a present back or deleting an idea: what of the shared costs goes with it.
export function potLoss(pot) {
  if (!pot) return '';
  const n = (pot.shares || []).length;
  const who = n ? tn(n, ', {n} Person gibt dazu', ', {n} Leute geben dazu') : '';
  return t(' Die Kostenaufteilung ({total}{who}) wird dabei für alle gelöscht, auch die Haken „bezahlt“.', { total: euro(pot.total_cents), who });
}

// target: { gift } or { wish }; payerId: who gets it; people: who may join besides the payer (never the gifted person).
export function potBlock(pot, { target, payerId, people }) {
  const me = state.me.id;
  if (!pot) {
    if (payerId !== me) return null;
    return h('div', { class: 'pot' },
      h('button', { class: 'btn ghost small', type: 'button', onClick: () => openPotForm(null, { target, people }) },
        icon('euro'), t('Kosten teilen')));
  }
  const mine = splitPot(pot).lines.find((l) => l.person_id === me);
  let action = null;
  if (pot.payer_id === me) {
    action = h('button', { class: 'btn ghost small', type: 'button', onClick: () => openPotForm(pot, { target, people }) }, t('Kosten bearbeiten'));
  } else if (mine) {
    action = h('button', { class: 'btn ghost small', type: 'button' }, t('Doch nicht dabei'));
    action.addEventListener('click', async () => {
      const ok = await confirmSheet(t('Nicht mehr dabei?'), t('{name} sieht dann, dass du nichts dazugibst.', { name: nameOf(pot.payer_id) }), t('Ja, nicht mehr dabei'));
      if (ok) busy(action, () => actions.joinPot(pot.id, false));
    });
  } else {
    action = h('button', { class: 'btn ghost small', type: 'button' }, icon('plus'), t('Ich bin dabei'));
    action.addEventListener('click', () => busy(action, async () => {
      await actions.joinPot(pot.id, true);
      toast(t('Eingetragen. {name} sieht jetzt, dass du dazugibst.', { name: nameOf(pot.payer_id) }));
    }));
  }
  return h('div', { class: 'pot' },
    h('p', { class: 'pot-line' }, icon('euro'), h('span', null, potSummary(pot))),
    mine ? h('p', { class: 'pot-mine' }, (mine.settled_at ? t('Dein Teil: {amount} · bezahlt', { amount: euro(mine.cents) }) : t('Dein Teil: {amount}', { amount: euro(mine.cents) }))) : null,
    h('div', { class: 'row' }, action, h('a', { class: 'btn ghost small', href: '#/geld' }, t('Wer zahlt wem'))));
}

// The block for an idea someone gets, and for a reserved wish. Who may join: the same people the server lets see it.
export function giftPotBlock(gift) {
  if (!gift.buyer_id) return null;
  const people = state.members.filter((m) => m.circle_id === gift.circle_id && m.person_id !== gift.recipient_id
    && m.person_id !== gift.buyer_id).map((m) => m.person_id);
  return potBlock(potOfGift(gift.id), { target: { gift: gift.id }, payerId: gift.buyer_id, people });
}

export function wishPotBlock(wish, res) {
  if (!res) return null;
  const circles = new Set(state.members.filter((m) => m.person_id === wish.owner_id).map((m) => m.circle_id));
  const people = [...new Set(state.members.filter((m) => circles.has(m.circle_id) && m.person_id !== wish.owner_id
    && m.person_id !== res.reserved_by).map((m) => m.person_id))];
  return potBlock(potOfWish(wish.id), { target: { wish: wish.id }, payerId: res.reserved_by, people });
}

// "12,50" in German, "12.50" in English (parseCents reads both)
const typed = (cents) => (cents == null ? '' : (cents / 100).toFixed(cents % 100 ? 2 : 0).replace('.', lang() === 'en' ? '.' : ','));

function openPotForm(pot, { target, people }) {
  const inPot = new Map((pot?.shares || []).map((s) => [s.person_id, s]));
  // everyone who may join, and anyone who is in but has left the circle since
  const ids = [...new Set([...people, ...inPot.keys()])].filter((id) => id !== state.me.id);
  return sheet(pot ? t('Kosten bearbeiten') : t('Kosten teilen'), (close) => {
    const total = h('input', { inputmode: 'decimal', maxlength: 12, value: typed(pot?.total_cents), placeholder: t('z. B. 60'), autocomplete: 'off' });
    const payerIn = h('input', { type: 'checkbox', checked: pot ? pot.payer_in : true });
    const rows = ids.map((id) => ({
      id,
      box: h('input', { type: 'checkbox', checked: inPot.has(id) }),
      amount: h('input', { inputmode: 'decimal', maxlength: 12, value: typed(inPot.get(id)?.cents), placeholder: t('gleicher Teil'),
        autocomplete: 'off', 'aria-label': t('Betrag für {name}', { name: nameOf(id) }) }),
    }));
    const preview = h('p', { class: 'field-hint', 'aria-live': 'polite' });
    const draft = () => ({
      payer_id: state.me.id,
      total_cents: parseCents(total.value),
      payer_in: payerIn.checked,
      shares: rows.filter((r) => r.box.checked).map((r) => ({ person_id: r.id, cents: parseCents(r.amount.value) })),
    });
    const showPreview = () => {
      const d = draft();
      if (!Number.isInteger(d.total_cents) || d.shares.some((s) => Number.isNaN(s.cents))) { preview.textContent = ''; return; }
      const { lines, payer_cents: own } = splitPot(d);
      preview.textContent = [...lines.map((l) => `${nameOf(l.person_id)} ${euro(l.cents)}`), t('du {amount}', { amount: euro(own) })].join(' · ');
    };
    for (const el of [total, payerIn, ...rows.flatMap((r) => [r.box, r.amount])]) el.addEventListener('input', showPreview);
    showPreview();

    const save = h('button', { class: 'btn primary', type: 'submit' }, t('Speichern'));
    const stop = pot ? h('button', { class: 'btn danger-ghost', type: 'button' }, t('Nicht mehr teilen')) : null;
    stop?.addEventListener('click', async () => {
      const ok = await confirmSheet(t('Nicht mehr teilen?'), t('Betrag, Mitmachende und Häkchen sind dann für alle weg.'), t('Ja, nicht mehr teilen'), true, true);
      if (ok) busy(stop, async () => { await actions.deletePot(pot.id); close(true); });
    });
    const form = h('form', { class: 'stack', novalidate: true },
      field(t('Was kostet es insgesamt?'), total, t('In Euro, z. B. 60 oder 12,50')),
      h('label', { class: 'check' }, payerIn, h('span', null, t('Ich zahle selbst mit'))),
      ids.length ? h('div', { class: 'field pot-people' }, h('span', { class: 'field-label' }, t('Wer gibt dazu?')),
        rows.map((r) => h('div', { class: 'pot-person' },
          h('label', { class: 'check pot-who' }, r.box, h('span', null, nameOf(r.id))), r.amount)),
        h('span', { class: 'field-hint' }, t('Ohne Betrag teilen sich alle den Rest gleich. Jede:r kann sich auch selbst eintragen.')))
        : null,
      preview,
      h('div', { class: 'row end' }, stop, save));

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const d = draft();
      if (!Number.isInteger(d.total_cents)) { toast(t('Bitte trag ein, was es insgesamt kostet, z. B. 60 oder 12,50.'), 'error'); total.focus(); return; }
      if (d.shares.some((s) => Number.isNaN(s.cents))) { toast(t('Ein Betrag sieht nicht richtig aus, z. B. 20 oder 12,50.'), 'error'); return; }
      if (d.shares.reduce((sum, s) => sum + (s.cents || 0), 0) > d.total_cents) {
        toast(t('Die festen Beträge sind zusammen mehr als der Gesamtpreis.'), 'error');
        return;
      }
      const was = (id) => inPot.get(id);
      const join = d.shares.filter((s) => !was(s.person_id)).map((s) => s.person_id);
      const leave = [...inPot.keys()].filter((id) => !d.shares.some((s) => s.person_id === id));
      const amounts = d.shares.filter((s) => (was(s.person_id)?.cents ?? null) !== s.cents).map((s) => ({ person: s.person_id, cents: s.cents }));
      busy(save, async () => {
        await actions.savePot({ pot: pot?.id || null, gift: target.gift || null, wish: target.wish || null,
          total: d.total_cents, payerIn: d.payer_in, join, leave, amounts });
        close(true);
        toast(t('Gespeichert. Die anderen sehen jetzt, was es kostet.'));
      });
    });
    return form;
  });
}
