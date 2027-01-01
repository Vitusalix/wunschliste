// "Drei Schritte, dann läuft's" on the overview for somebody new (js/firststeps.js says for whom; Vitus 01.01.2027):
// the first wish, notices on this device, the app on the home screen. Goes when all is ticked or when it is closed.
import { h, icon, toast } from '../ui.js';
import { t } from '../i18n.js';
import { state, openWishesOf } from '../store.js';
import { isNew, remember, steps } from '../firststeps.js';
import { kind, isStandalone, installDone } from '../install.js';
import { knownPush, askPush, switchPushOn, explainPush } from './pushbell.js';

const mine = () => openWishesOf(state.me.id).length;
// The own row among the persons has the day; the app may have been opened before the list is loaded.
const since = () => state.persons.find((p) => p.id === state.me.id)?.created_at;
export const isBeginner = () => isNew({ person: state.me.id, since: since(), wishes: mine() });
const finished = () => remember({ person: state.me.id, value: 'done' });

const TITLES = { 1: () => t('Ein Schritt, dann läuft’s'), 2: () => t('Zwei Schritte, dann läuft’s'), 3: () => t('Drei Schritte, dann läuft’s') };
const WORDS = {
  wish: () => [t('Ersten Wunsch eintragen'), t('Ein Link reicht, den Rest füllt die App')],
  push: (push) => [t('Mitteilungen einschalten'), push === 'install-first' ? t('Auf dem iPhone erst vom Startbildschirm aus') : t('Wenn jemand im Chat schreibt')],
  app: () => [t('Auf den Startbildschirm legen'), t('Dann öffnet sie sich wie jede App')],
};

export function startCard() {
  const node = h('section', { class: 'card start-card', 'aria-label': t('Erste Schritte') });
  const draw = (push) => {
    const list = steps({ wishes: mine(), push, installed: isStandalone() || installDone(), canInstall: kind !== 'desktop' });
    const done = list.filter((step) => step.done).length;
    if (done === list.length) {
      finished();
      node.remove();
      toast(t('Fertig. Viel Spaß beim Wünschen!'));
      return;
    }
    const act = {
      wish: () => { location.hash = '#/me'; },
      app: () => { location.hash = '#/installieren'; },
      push: async (event) => {
        if (push === 'off') draw(await switchPushOn(event.currentTarget));
        else explainPush(push);
      },
    };
    node.replaceChildren(
      h('div', { class: 'start-head' },
        h('div', { class: 'grow' }, h('h2', { class: 'card-title' }, TITLES[list.length]()),
          h('p', { class: 'muted small' }, t('{done} von {n} erledigt', { done, n: list.length }))),
        h('button', { class: 'context-close', type: 'button', 'aria-label': t('Erste Schritte ausblenden'),
          onClick: () => { finished(); node.remove(); } }, '×')),
      h('ol', { class: 'start-steps' }, list.map((step, i) => {
        const [title, why] = WORDS[step.key](push);
        const inner = [h('span', { class: 'start-mark', 'aria-hidden': 'true' }, step.done ? icon('check') : String(i + 1)),
          h('span', { class: 'grow' }, h('span', { class: 'start-title' }, title, step.done ? h('span', { class: 'visually-hidden' }, ` (${t('erledigt')})`) : null),
            h('span', { class: 'start-why' }, why))];
        return h('li', { class: step.done ? 'done' : '' }, step.done ? h('div', { class: 'start-step' }, inner)
          : h('button', { class: 'start-step', type: 'button', onClick: act[step.key] }, inner, h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')));
      })));
    node.hidden = false;
  };
  if (knownPush()) draw(knownPush());
  else { // a moment until the browser has said whether notices work here: then the steps stand still
    node.hidden = true;
    askPush().then(draw);
  }
  return node;
}
