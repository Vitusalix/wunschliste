// Entry without a known person: claim an invite link/code, or first-time setup (#setup).
import { h, field, busy, toast } from '../ui.js';
import { extractCode, claimCode, bootstrap } from '../supa.js';
import { logo } from '../logo.js';
import { typedGroupCode } from '../joinrules.js';
import { t, lang, pickLang } from '../i18n.js';

// Two quiet buttons for the screens before sign-in. The names of the languages are not translated.
// app.js draws the screen again on 'wishlist-lang', so what was typed so far is gone afterwards.
export function langSwitch() {
  const one = (value, name) => h('button', { class: 'btn ghost small', type: 'button', lang: value,
    'aria-pressed': lang() === value ? 'true' : 'false', onClick: () => pickLang(value) }, name);
  return h('div', { class: 'row wrap lang-switch', role: 'group', 'aria-label': t('Sprache') }, one('de', 'Deutsch'), one('en', 'English'));
}

export function renderGate(onReady, { setup = false, onGroupCode = null } = {}) {
  return setup ? setupForm(onReady) : codeForm(onReady, onGroupCode);
}

function codeForm(onReady, onGroupCode) {
  const input = h('input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
    placeholder: t('z. B. K7QM-2XTR-9HBW') });
  const go = h('button', { class: 'btn primary wide', type: 'submit' }, t('Los geht’s'));
  const form = h('form', { class: 'stack' },
    field(t('Dein Link oder Code'), input, t('Steht in der Nachricht mit deinem persönlichen Link.')), go);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const group = onGroupCode && typedGroupCode(input.value); // the invitation link of a circle
    if (group) {
      onGroupCode(group);
      return;
    }
    const code = extractCode(input.value);
    if (code.length < 12) {
      toast(t('Bitte den ganzen Link oder Code einfügen.'), 'error');
      return;
    }
    busy(go, async () => {
      await claimCode(code);
      onReady();
    });
  });
  return h('div', { class: 'page gate' },
    h('div', { class: 'gate-star', 'aria-hidden': 'true' }, logo()),
    h('h1', null, t('Unsere Wunschliste')),
    h('p', null, t('Diese Wunschliste ist privat. Tippe in der Nachricht auf deinen persönlichen Link, oder füge ihn hier ein.')),
    h('div', { class: 'card' }, form),
    h('p', { class: 'muted small' }, t('Keinen Link bekommen? Frag die Person, die dich eingeladen hat.')),
    langSwitch());
}

// Shown only before anyone exists. The first person becomes admin.
function setupForm(onReady) {
  const name = h('input', { maxlength: 40, autocomplete: 'given-name', placeholder: t('Dein Vorname') });
  const circle = h('input', { maxlength: 60, value: t('Familie') });
  const go = h('button', { class: 'btn primary wide', type: 'submit' }, t('Einrichten'));
  const form = h('form', { class: 'stack' },
    field(t('Dein Name'), name, t('So sehen dich die anderen.')),
    field(t('Name der Gruppe'), circle), go);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!name.value.trim() || !circle.value.trim()) {
      toast(t('Bitte beide Felder ausfüllen.'), 'error');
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
    h('h1', null, t('Erste Einrichtung')),
    h('p', null, t('Das geht nur einmal: Wer das hier ausfüllt, verwaltet die Wunschliste und lädt die anderen ein.')),
    h('div', { class: 'card' }, form),
    langSwitch());
}

export function renderClaiming() {
  return h('div', { class: 'page gate' },
    h('div', { class: 'gate-star spin', 'aria-hidden': 'true' }, logo()),
    h('p', null, t('Einen Moment, ich melde dich an …')));
}
