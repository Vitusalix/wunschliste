// Help: how it works, how to put it on the home screen, a new install, own code for other devices.
import { h, icon, toast } from '../ui.js';
import { t, mark } from '../i18n.js';
import { savedCode, formatCode, inviteLink } from '../supa.js';
import { state, canNews } from '../store.js';
import { installEntry } from './install.js';
import { feedbackSection } from './feedback.js';

// "App neu installieren", folded: Android takes a new icon or start colour only with a new install; everything else
// comes by itself. The own link has to be safe first. Without a code on this device the steps are not shown at all:
// whoever uninstalls then may not get back in without the person who runs the list.
function reinstall(code) {
  const steps = (items) => h('ol', { class: 'help-steps' }, items.map((text) => h('li', null, t(text))));
  return h('details', { class: 'card help-more' },
    h('summary', null, h('h2', null, t('App neu installieren'))),
    h('div', { class: 'stack' },
      h('p', null, t('Nur nötig, wenn das Zeichen auf dem Startbildschirm oder die Farben beim Start nicht stimmen. Sonst nie: Alles andere bringt die App von selbst auf den neuen Stand.')),
      code ? [
        h('p', null, h('strong', null, t('Zuerst deinen Link sichern. ')), t('Tippe unten auf „Meinen Link kopieren“ und schick ihn dir selbst, zum Beispiel in einer Nachricht oder Notiz. Angefangene Entwürfe vorher fertig machen.')),
        h('h3', null, t('Android')),
        steps([mark('Das Zeichen der Wunschliste gedrückt halten und „Deinstallieren“ wählen. Fragt das Handy, ob auch Daten gelöscht werden sollen: Nein.'),
          mark('Die Wunschliste in Chrome öffnen, zum Beispiel über deinen gesicherten Link.'),
          mark('Auf die drei Punkte tippen, dann auf die Zeile mit „Installieren“ oder „Startbildschirm“.'),
          mark('Bist du danach abgemeldet, öffne deinen gesicherten Link.')]),
        h('h3', null, t('iPhone')),
        steps([mark('Das Zeichen der Wunschliste gedrückt halten und löschen.'),
          mark('Die Wunschliste in Safari öffnen, zum Beispiel über deinen gesicherten Link.'),
          mark('Auf das Teilen-Zeichen tippen, dann auf „Zum Home-Bildschirm“ und „Hinzufügen“.'),
          mark('Über das neue Zeichen öffnen. Die App fragt einmal nach deinem Link: den gesicherten Link einsetzen.')]),
        h('p', { class: 'muted small' }, t('Bilder zu jedem Schritt zeigt „App installieren“ weiter oben, sobald die Wunschliste im Browser offen ist.')),
      ] : [
        h('p', { class: 'warn-text' }, t('Auf diesem Gerät ist kein Code gespeichert. Bitte NICHT deinstallieren, sonst kommst du vielleicht nicht mehr rein. Bitte zuerst die Person, die die Wunschliste verwaltet, um deinen Link.')),
        state.me?.is_admin ? h('p', { class: 'muted small' }, t('Du verwaltest selbst? Dann über Verwaltung → bei „(du)“ → „Link teilen“. Dein alter Link gilt danach nicht mehr.')) : null,
      ]));
}

export function renderHelp() {
  const code = savedCode();
  return h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), t('Übersicht')),
      h('h1', null, t('So funktioniert’s'))),
    canNews() ? h('a', { class: 'btn ghost wide', href: '#/neuigkeiten' }, icon('bell'), t('Neuigkeiten')) : null, // 026
    feedbackSection(),
    h('section', { class: 'card stack' },
      h('h2', null, t('Das Geheimnis')),
      h('p', null, t('Du siehst bei allen anderen, was schon besorgt wird, und kannst im Chat mit den anderen planen. Bei deiner eigenen Liste siehst du davon nichts. Das prüft der Server, nicht nur die App.')),
      h('p', null, t('Wenn ein Geschenk übergeben ist, tippt die schenkende Person „Ist verschenkt“. Dann verschwindet der Wunsch von der Liste. Nach Weihnachten fragt die Übersicht einmal nach allen zusammen.'))),
    h('section', { class: 'card stack' },
      h('h2', null, t('Besorgen und einkaufen')),
      h('p', null, t('Tippst du bei einem Wunsch auf „Ich besorge das“, steht er unter „Einkauf“. Dort hakst du ab, was gekauft ist, trägst ein, was es dich wirklich kostet, und legst ein Budget fest, insgesamt oder pro Person. Preise, Haken und Budget siehst nur du.')),
      h('p', null, t('Ganz unten steht, bei wem noch Wünsche frei sind. Auf jeder Liste zeigt „Frei“ nur, was noch niemand besorgt, und „Von mir“, was du besorgst.'))),
    h('section', { class: 'card stack' },
      h('h2', null, t('Kosten teilen')),
      h('p', null, t('Schenkt ihr etwas zusammen, tippt die Person, die es kauft, auf „Kosten teilen“. Wer mitmachen will, tippt auf „Ich bin dabei“. Unter „Was zahle ich an wen“ siehst du, wer wem noch etwas gibt, und hakst es ab.'))),
    h('section', { class: 'card stack' },
      h('h2', null, t('Geschenkideen')),
      h('p', null, t('Dir fällt etwas ein, das sich jemand gar nicht gewünscht hat? Trag es unten auf der Liste der Person unter „Ideen“ ein. Die Person sieht es nie.'))),
    h('section', { class: 'card stack' },
      h('h2', null, t('Termine')),
      h('p', null, t('Oben rechts unter „Mehr“ (am Computer das Kalender-Zeichen) stehen Geburtstage und Feste. Wer mag, bekommt vorher eine kurze Mail.'))),
    h('section', { class: 'card stack' },
      h('h2', null, t('Entwürfe')),
      h('p', null, t('Einen angefangenen Wunsch sichert die App von selbst auf diesem Gerät. Er liegt als „Entwurf“ oben in „Meine Wünsche“, die anderen sehen ihn nicht. Eigene Fotos wählst du beim Weitermachen neu.')),
      h('p', null, t('Auf dem iPhone kann Safari Entwürfe löschen, wenn du die Wunschliste eine Woche lang nicht antippst. Vom Home-Bildschirm aus geöffnet passiert das laut Apple nicht.'))),
    h('section', { class: 'card stack' },
      h('h2', null, t('Chat')),
      h('p', null, t('Zu jeder Liste gibt es einen Chat der Schenkenden. Eine Nachricht antippen, um darauf zu antworten. Mit dem Geschenk-Knopf neben dem Eingabefeld hängst du einen Wunsch an, über den ihr reden wollt. Links in Nachrichten lassen sich antippen.')),
      h('p', null, t('Über die drei Punkte an einer Nachricht kannst du antworten und deine eigenen Nachrichten löschen. Mit dem Mikrofon schickst du eine Sprachnachricht: gedrückt halten und loslassen, oder kurz tippen und ohne Halten sprechen. Sprachnachrichten werden nicht übersetzt.')),
      h('p', null, t('Unter „Chats“ → „Zu zweit“ schreibst du einer Person direkt. Das lest nur ihr zwei. Die Person liest alles, also nichts über ihre Geschenke schreiben.')),
      h('p', null, t('Unter „Chats“ (unten in der Leiste) siehst du alle Chats auf einen Blick. Mit der Glocke oben schaltest du Mitteilungen für dieses Gerät ein. Auf dem iPhone geht das nur, wenn die Wunschliste auf dem Home-Bildschirm liegt.'))),
    h('section', { class: 'card stack' },
      h('h2', null, t('Aussehen')),
      h('p', null, t('Die Darstellung findest du oben rechts unter „Mehr“ (am Computer das Kreis-Symbol): Edel oder Edel Weihnachten, hell oder dunkel. Ohne eigene Wahl richtet sich hell oder dunkel nach deinem Handy. Vom 1. bis 26. Dezember ist von selbst Edel Weihnachten. Mit der Christbaumkugel auf der Übersicht schaltest du es an oder aus. Das gilt nur auf deinem Gerät.')),
      h('p', null, t('Jede Person hat eine Farbe. Ihre Liste ist ein Päckchen mit Band in dieser Farbe. Was du besorgst, bekommt Band, Schleife und den Anhänger „Von dir“.'))),
    h('section', { class: 'card stack' },
      h('h2', null, t('Als App auf den Startbildschirm')),
      installEntry(),
      h('p', { class: 'muted small' }, t('Auf dem iPhone fragt die App beim ersten Öffnen vom Home-Bildschirm einmal nach deinem Code (steht unten).'))),
    reinstall(code),
    h('section', { class: 'card stack' },
      h('h2', null, t('Dein persönlicher Code')),
      code
        ? [h('code', { class: 'link-box' }, formatCode(code)),
          h('p', { class: 'muted small' }, t('Damit kannst du dich auf einem weiteren Gerät anmelden. Bitte nicht weitergeben.')),
          h('button', { class: 'btn ghost', type: 'button', onClick: async () => {
            try {
              await navigator.clipboard.writeText(inviteLink(code));
              toast(t('Dein Link ist kopiert'));
            } catch {
              toast(t('Kopieren ging nicht.'), 'error');
            }
          } }, t('Meinen Link kopieren'))]
        : h('p', { class: 'muted' }, t('Auf diesem Gerät ist kein Code gespeichert. Für ein neues Gerät hilft dir die Person, die die Wunschliste verwaltet.'))));
}
