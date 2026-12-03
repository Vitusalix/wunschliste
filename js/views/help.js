// Help: how it works, how to put it on the home screen, own code for other devices.
import { h, icon, toast } from '../ui.js';
import { savedCode, formatCode, inviteLink } from '../supa.js';
import { installEntry } from './install.js';

export function renderHelp() {
  const code = savedCode();
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), 'Übersicht'),
      h('h1', null, 'So funktioniert’s')),
    h('section', { class: 'card stack' },
      h('h2', null, 'Das Geheimnis'),
      h('p', null, 'Du siehst bei allen anderen, was schon besorgt wird, und kannst im Chat mit den anderen '
        + 'planen. Bei deiner eigenen Liste siehst du davon nichts. Das prüft der Server, nicht nur die App.'),
      h('p', null, 'Wenn ein Geschenk übergeben ist, tippt die schenkende Person „Ist verschenkt“. '
        + 'Dann verschwindet der Wunsch von der Liste.')),
    h('section', { class: 'card stack' },
      h('h2', null, 'Entwürfe'),
      h('p', null, 'Einen angefangenen Wunsch sichert die App von selbst auf diesem Gerät. Er liegt als „Entwurf“ oben in '
        + '„Meine Wünsche“, die anderen sehen ihn nicht. Eigene Fotos wählst du beim Weitermachen neu.'),
      h('p', null, 'Auf dem iPhone kann Safari Entwürfe löschen, wenn du die Wunschliste eine Woche lang nicht antippst. '
        + 'Vom Home-Bildschirm aus geöffnet passiert das laut Apple nicht.')),
    h('section', { class: 'card stack' },
      h('h2', null, 'Chat'),
      h('p', null, 'Zu jeder Liste gibt es einen Chat der Schenkenden. Eine Nachricht antippen, um darauf zu antworten. '
        + 'Mit dem Geschenk-Knopf neben dem Eingabefeld hängst du einen Wunsch an, über den ihr reden wollt. '
        + 'Links in Nachrichten lassen sich antippen.'),
      h('p', null, 'Unter „Chats“ (unten in der Leiste) siehst du alle Chats auf einen Blick und kannst Benachrichtigungen '
        + 'einschalten. Auf dem iPhone geht das nur, wenn die Wunschliste auf dem Home-Bildschirm liegt.')),
    h('section', { class: 'card stack' },
      h('h2', null, 'Aussehen'),
      h('p', null, 'Oben rechts öffnet das Kreis-Symbol die Darstellung: Edel oder Edel Weihnachten, hell oder dunkel. '
        + 'Ohne eigene Wahl richtet sich hell oder dunkel nach deinem Handy. Vom 1. bis 26. Dezember ist von selbst '
        + 'Edel Weihnachten. Mit der Christbaumkugel auf der Übersicht schaltest du es an oder aus. Das gilt nur auf '
        + 'deinem Gerät.'),
      h('p', null, 'Jede Person hat eine eigene Farbe. Ihre Liste ist ein Päckchen mit Band in dieser Farbe. Was du '
        + 'besorgst, bekommt Band, Schleife und den Anhänger „Von dir“.')),
    h('section', { class: 'card stack' },
      h('h2', null, 'Als App auf den Startbildschirm'),
      installEntry(),
      h('p', { class: 'muted small' }, 'Auf dem iPhone fragt die App beim ersten Öffnen vom Home-Bildschirm einmal nach deinem '
        + 'Code (steht unten).')),
    h('section', { class: 'card stack' },
      h('h2', null, 'Dein persönlicher Code'),
      code
        ? [h('code', { class: 'link-box' }, formatCode(code)),
          h('p', { class: 'muted small' }, 'Damit kannst du dich auf einem weiteren Gerät anmelden. Bitte nicht weitergeben.'),
          h('button', { class: 'btn ghost', type: 'button', onClick: async () => {
            try {
              await navigator.clipboard.writeText(inviteLink(code));
              toast('Dein Link ist kopiert');
            } catch {
              toast('Kopieren ging nicht.', 'error');
            }
          } }, 'Meinen Link kopieren')]
        : h('p', { class: 'muted' }, 'Auf diesem Gerät ist kein Code gespeichert. Für ein neues Gerät hilft '
          + 'dir die Person, die die Wunschliste verwaltet.')));
}
