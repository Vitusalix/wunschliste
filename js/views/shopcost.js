// What the shopping list costs me (js/views/shopping.js, Vitus 08.12.: variant A with a budget): planned, bought and
// still open at the top, my budget, and my own price for a present. Prices and budget are mine alone (029); the price
// on the wish stays as its owner typed it.
import { h, icon, busy, toast, sheet, field } from '../ui.js';
import { t, locale } from '../i18n.js';
import { actions, canBuy, canPrice, state } from '../store.js';
import { euro, parseCents } from '../split.js';

const MAX_CENTS = 10_000_000;
// "12,50" in German, "12.50" in English (parseCents reads both)
const amountText = (cents) => (cents == null ? '' : (cents / 100).toLocaleString(locale(), { maximumFractionDigits: 2, useGrouping: false }));

export function costCard(list) {
  const { planned, spent, unpriced } = list.cost;
  const total = list.open + list.done;
  const cell = (label, value, cls = '') => h('div', { class: 'shop-cost-cell' }, h('span', { class: 'shop-cost-label' }, label),
    h('span', { class: `shop-cost-value ${cls}` }, value));
  const note = [canBuy() ? t('{done} von {total} gekauft', { done: list.done, total }) : null,
    unpriced ? t('{n} ohne Preis', { n: unpriced }) : null].filter(Boolean).join(' · ');
  return h('section', { class: 'card shop-cost', 'aria-label': t('Kosten') },
    h('div', { class: 'shop-cost-grid' },
      cell(t('Geplant'), euro(planned)),
      canBuy() ? cell(t('Gekauft'), euro(spent), 'is-spent') : null,
      canBuy() ? cell(t('Noch offen'), euro(Math.max(0, planned - spent))) : null),
    canBuy() && planned ? h('span', { class: 'progress', 'aria-hidden': 'true' }, h('span', { style: `--p:${Math.round((spent / planned) * 100)}%` })) : null,
    note ? h('p', { class: 'shop-cost-note' }, note) : null,
    h('p', { class: 'shop-cost-note' }, t('Bei geteilten Kosten zählt nur dein Anteil.')),
    canPrice() ? budgetRow(planned) : null);
}

function budgetRow(planned) {
  const budget = state.myBudget;
  const edit = h('button', { class: 'btn ghost small', type: 'button', onClick: openBudget },
    icon('pen'), budget == null ? t('Budget festlegen') : t('Ändern'));
  if (budget == null) return h('div', { class: 'shop-budget' }, h('span', { class: 'shop-cost-label grow' }, t('Kein Budget')), edit);
  const over = planned - budget;
  return h('div', { class: 'shop-budget-box' },
    h('div', { class: 'shop-budget' }, h('span', { class: 'grow' }, h('span', { class: 'shop-cost-label' }, t('Dein Budget')), ' ',
      h('strong', null, euro(budget))), edit),
    h('span', { class: `progress shop-budget-bar${over > 0 ? ' is-over' : ''}`, 'aria-hidden': 'true' },
      h('span', { style: `--p:${budget ? Math.min(100, Math.round((planned / budget) * 100)) : 100}%` })),
    h('p', { class: `shop-budget-text${over > 0 ? ' is-over' : ''}` },
      over > 0 ? t('{amount} über dem Budget', { amount: euro(over) }) : t('Noch {amount} Luft', { amount: euro(-over) })));
}

// One sheet for both: an amount, saved, or taken away again.
function amountSheet({ title, label, hint, value, clearLabel, save }) {
  return sheet(title, (close) => {
    const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: amountText(value), placeholder: t('z. B. 25') });
    const ok = h('button', { class: 'btn primary', type: 'submit' }, t('Speichern'));
    const clear = value == null ? null : h('button', { class: 'btn ghost', type: 'button', onClick: () => busy(clear, async () => {
      await save(null);
      close(true);
    }) }, clearLabel);
    return h('form', { class: 'stack', onSubmit: (event) => {
      event.preventDefault();
      const cents = parseCents(input.value);
      if (cents == null) { input.focus(); return; }
      if (!Number.isFinite(cents) || cents < 0 || cents > MAX_CENTS) { toast(t('Bitte einen Betrag zwischen 0 und 100.000 € eingeben.'), 'error'); return; }
      busy(ok, async () => {
        await save(cents);
        close(true);
      });
    } }, field(label, input, hint), h('div', { class: 'row end' }, clear, ok));
  });
}

function openBudget() {
  amountSheet({
    title: t('Dein Budget'), label: t('Wie viel willst du insgesamt ausgeben? (€)'), value: state.myBudget,
    hint: t('Nur du siehst es. Es zählt alles auf dieser Liste, auch was du bei anderen dazugibst.'),
    clearLabel: t('Kein Budget'), save: (cents) => actions.setMyBudget(cents),
  });
}

// A budget for one person, at the end of their presents; the head of the group shows how far it goes.
export function personBudgetButton(personId, name) {
  if (!canPrice()) return null;
  const cents = state.personBudgets[personId] ?? null;
  return h('button', { class: 'btn ghost small shop-person-budget', type: 'button', onClick: () => amountSheet({
    title: t('Budget für {name}', { name }), label: t('Wie viel willst du für {name} ausgeben? (€)', { name }), value: cents,
    hint: t('Nur du siehst es. Es zählt, was du für {name} besorgst, mit deinem Anteil bei geteilten Kosten.', { name }),
    clearLabel: t('Kein Budget'), save: (value) => actions.setMyBudget(value, personId),
  }) }, icon('pen'), cents == null ? t('Budget für {name} festlegen', { name }) : t('Budget für {name}: {amount}', { name, amount: euro(cents) }));
}

// The price at the right of a present: tap to say what it really costs me. Shared costs are changed under "Kosten teilen".
export function priceButton(item) {
  const text = item.cents == null ? t('Preis?') : item.source === 'wish' ? t('ca. {price}', { price: euro(item.cents) }) : euro(item.cents);
  if (!canPrice() || item.pot) return h('span', { class: 'shop-price' }, text);
  return h('button', { class: `shop-price is-edit${item.cents == null ? ' is-missing' : ''}`, type: 'button',
    'aria-label': t('Preis von „{title}“ ändern: {price}', { title: item.title, price: text }),
    onClick: () => amountSheet({
      title: item.title, label: t('Was kostet es dich? (€)'), value: item.source === 'mine' ? item.cents : null,
      hint: item.price ? t('Auf dem Wunsch steht: {price}. Nur du siehst deinen Preis, der Wunsch bleibt, wie er ist.', { price: item.price })
        : t('Nur du siehst deinen Preis, der Wunsch bleibt, wie er ist.'),
      clearLabel: t('Preis vom Wunsch nehmen'), save: (cents) => actions.setMyPrice(item, cents),
    }) }, text, icon('pen'));
}
