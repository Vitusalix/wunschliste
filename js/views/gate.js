// Entry without a known person: claim an invite link/code, or first-time setup (#setup).
import { h, field, busy, toast } from '../ui.js';
import { extractCode, claimCode, bootstrap } from '../supa.js';
import { logo } from '../logo.js';
import { typedGroupCode } from '../joinrules.js';

export function renderGate(onReady, { setup = false, onGroupCode = null } = {}) {
  return setup ? setupForm(onReady) : codeForm(onReady, onGroupCode);
}

function codeForm(onReady, onGroupCode) {
  const input = h('input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
    placeholder: 'z. B. K7QM-2XTR-9HBW' });
  const go = h('button', { class: 'btn primary wide', type: 'submit' }, 'Los geht’s');
  const form = h('form', { class: 'stack' },
    field('Dein Link oder Code', input, 'Steht in der Nachricht mit deinem persönlichen Link.'), go);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const group = onGroupCode && typedGroupCode(input.value); // the invitation link of a circle
    if (group) {
      onGroupCode(group);
      return;
    }
    const code = extractCode(input.value);
    if (code.length < 12) {
      toast('Bitte den ganzen Link oder Code einfügen.', 'error');
      return;
    }
    busy(go, async () => {
      await claimCode(code);
      onReady();
    });
  });
  return h('div', { class: 'page gate' },
    h('div', { class: 'gate-star', 'aria-hidden': 'true' }, logo()),
    h('h1', null, 'Unsere Wunschliste'),
    h('p', null, 'Diese Wunschliste ist privat. Tippe in der Nachricht auf deinen persönlichen Link, '
      + 'oder füge ihn hier ein.'),
    h('div', { class: 'card' }, form),
    h('p', { class: 'muted small' }, 'Keinen Link bekommen? Frag die Person, die dich eingeladen hat.'));
}

// Shown only before anyone exists. The first person becomes admin.
function setupForm(onReady) {
  const name = h('input', { maxlength: 40, autocomplete: 'given-name', placeholder: 'Dein Vorname' });
  const circle = h('input', { maxlength: 60, value: 'Familie' });
  const go = h('button', { class: 'btn primary wide', type: 'submit' }, 'Einrichten');
  const form = h('form', { class: 'stack' },
    field('Dein Name', name, 'So sehen dich die anderen.'),
    field('Name der Gruppe', circle), go);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!name.value.trim() || !circle.value.trim()) {
      toast('Bitte beide Felder ausfüllen.', 'error');
      return;
    }
    busy(go, async () => {
      await bootstrap(name.value.trim(), circle.value.trim());
      history.replaceState(null, '', location.pathname + location.search + '#/admin');
      onReady();
    });
  });
  return h('div', { class: 'page gate' },
    h('div', { class: 'gate-star', 'aria-hidden': 'true' }, logo()),
    h('h1', null, 'Erste Einrichtung'),
    h('p', null, 'Das geht nur einmal: Wer das hier ausfüllt, verwaltet die Wunschliste und lädt die anderen ein.'),
    h('div', { class: 'card' }, form));
}

export function renderClaiming() {
  return h('div', { class: 'page gate' },
    h('div', { class: 'gate-star spin', 'aria-hidden': 'true' }, logo()),
    h('p', null, 'Einen Moment, ich melde dich an …'));
}
