# Wunschliste

Small family wishlist web app (German and English UI). Everyone has their own list; the others reserve wishes
("Ich besorge das") and chat per list, e.g. to buy something together. The person being gifted never
receives reservations or chat messages of their own list. This is enforced by the database
(row level security), not only hidden in the UI.

No personal data lives in this repository. Names, wishes and messages are stored in Supabase (EU, Frankfurt).

## How it works

- **Static site** (plain HTML/CSS/ES modules, no build step), hosted on GitHub Pages.
- **Supabase**: Postgres + row level security, Storage for optional wish pictures (private bucket, signed URLs).
- **Live updates**: everyone follows only their own row in `pulses`, which says "something you may see has changed".
  Realtime does not apply RLS to DELETE events, so the real tables must not be followed.
- **Sign-in without accounts**: every device signs in as an anonymous Supabase user. A personal invite link
  (`…/#k=XXXX-XXXX-XXXX`) maps that device to a person via `claim_invite()`. Codes are stored only as SHA-256
  hashes. A new link for a person revokes the old one and signs out the devices that used it.
- **Invitation link for a circle** (`…/#g=XXXX-XXXX-XXXX-XXXX`, 7 days, 10 people): whoever opens it types a name and waits.
  An admin of the circle says who it is; until then nobody new exists and the access rules turn the device away. The approval
  is needed because a second account of the same human would see the reservations on their own list. Codes are made on the
  devices, the database only gets their SHA-256 hashes (`013_join.sql`).
- **Circles**: people only see lists of people they share a circle with (e.g. "Familie", later "Freunde").
- **Admin**: the first person (`#setup`, works only while the database is empty) becomes admin and invites others.

| Path | Purpose |
|---|---|
| `index.html`, `css/`, `js/` | the app (`js/views/*` one file per screen) |
| `css/theme-edel.css`, `css/theme-xmas.css` | the two looks as color tokens (Edel all year, Edel Weihnachten 1 to 26 December or by choice), each light and dark; `theme-edel.css` also holds the seven person colors |
| `css/edel.css`, `css/gift.css`, `js/gift.js` | the Edel shapes (gold lines, sharp corners, small capitals) and the presents: lists as packages with a ribbon in the person's color, what you get tied up with a bow and the tag "Von dir" |
| `js/look.js` | picks look and light/dark before the first paint (plain script, saved per device) |
| `fonts/`, `css/fonts.css` | self-hosted fonts (SIL Open Font License), so nothing is loaded from Google |
| `js/price.js`, `js/importprice.js` | typed and imported prices become "12,50 €" or "25 $"; tests: `node js/price.test.mjs`, `node js/importprice.test.mjs` |
| `js/drafts.js` | unfinished new wishes, kept on the device only (one entry per person and draft); test: `node js/drafts.test.mjs` |
| `js/orview.js` | or-groups ("+ Oder …", one of them is enough): ordinary wishes with the same `wishes.or_group` (migration 015), shown together in one gold frame; test: `node js/orview.test.mjs` |
| `js/importlist.js` | reads pasted lists (boxes, notes, several links) without losing a word; test: `node js/importlist.test.mjs` |
| `js/aisort.js`, `js/aisortcall.js`, `js/aisortview.js` | "Mit KI sortieren": a raw list (messenger, notes) goes to Claude, but the answer only counts if every word, number, price and link is in the original text and every line ends up in a wish or is shown as left over; links are sent as numbers, never as addresses; test: `node js/aisort.test.mjs` (invented lists in `js/aisortlists.mjs`) |
| `supabase/functions/sort-list/` | the edge function behind it (`claude-sonnet-5-5`, only for signed-in people, no text in logs, nothing stored; secret `ANTHROPIC_API_KEY`); test: `node supabase/functions/sort-list/request.test.mjs` |
| `js/trtext.js`, `js/translate.js` | translations German/English of what people write (wishes, gift ideas, chat): made once on the writer's device right before saving, stored next to the text (column `tr`, migration 018) so the same rules apply; links go out as numbers, personal links and codes never; `js/store.js` shows others' texts in the reader's language (`persons.lang`, chosen under "Darstellung"), `js/trview.js` is the "Original" switch below them, and the writer's device catches up on older texts; `js/trread.js`: who reads English gets texts of others that came without a translation translated on their own device and kept there only (never in the database, at most 120 texts per visit); tests: `node js/trtext.test.mjs`, `node js/trread.test.mjs` |
| `supabase/functions/translate/` | the edge function behind it (`claude-haiku-5-5`, only for signed-in people, reads nothing from the database, no text in logs, nothing stored); test: `node supabase/functions/translate/request.test.mjs` |
| `js/i18n.js`, `js/i18n/` | the app's own texts in German or English, in the language the person chose (`persons.lang`, before sign-in the one this device used last): German stays in the code and is the key, `t('Speichern')`; English lives in `js/i18n/en-*.js`, one file per area; dates and amounts follow (`en-GB`); switching draws the screen again at once; test: `node js/i18n.test.mjs` (English missing or left over, German left outside of `t()`, files over 400 lines), `node js/i18n/scan.mjs <files>` lists what is open in some files |
| `js/aiprompt.js` | "Vorlage für deine KI" in the import: a prompt (German or English) for one's own assistant, whose list fits the import as it is (boxes, " – " between the parts, "Notiz:"/"Note:"); test: `node js/aiprompt.test.mjs` |
| `supabase/functions/link-preview/` | reads name, price and picture from a shop page; `shopimage.ts` finds the main picture of Amazon pages in the page itself (only addresses the page names, only from Amazon's picture server); test: `node supabase/functions/link-preview/shopimage.test.mjs` |
| `js/share.js` | "Teilen" to the app: several lines or links open the import with the whole text, a single link the wish form; `sw.js` answers share addresses with the plain page, so the text does not reach GitHub Pages; test: `node js/share.test.mjs` |
| `js/ownlink.js` | personal links and codes never become a wish, a draft, a chat message or a shop lookup; test: `node js/ownlink.test.mjs` |
| `js/already.js` | the import: what stands on the own list already, or twice in the same text, only loses its tick and says why; compared on the device, only with the wishes the owner sees; test: `node js/already.test.mjs` |
| `js/once.js` | importing a list never adds a wish twice, even if an answer got lost; test: `node js/once.test.mjs` |
| `js/install.js`, `js/installplan.js` | "App installieren": catches the browser's install offer, once per device; drawn steps for browsers without one (`js/views/install*.js`); test: `node js/installplan.test.mjs` |
| `js/invitetext.js` | the message that goes with a personal link |
| `js/linkflow.js` | making a personal link in an order in which it can never get lost; test: `node js/linkflow.test.mjs` |
| `js/join.js`, `js/joinrules.js`, `js/views/join.js`, `js/views/joinadmin.js` | the invitation link of a circle: asking, waiting, approving, and a warning if a name sounds like somebody who is in already; test: `node js/joinrules.test.mjs` |
| `js/listview.js`, `js/listbar.js` | sorting, numbers and the big or slim view of a wish list, saved per device; order and numbers never depend on reservations; test: `node js/listview.test.mjs` |
| `js/listfilter.js` | "Alle, Frei, Von mir" above somebody else's list: or-groups stay whole, numbers stay those of the whole list, what was shown does not slip away when it gets taken; never on the own list; test: `node js/listfilter.test.mjs` |
| `js/views/strip.js`, `js/views/homecards.js`, `js/views/more.js`, `css/home.css` | the overview on a phone: a small bar with what is open, at most one card that asks for something, and "Mehr" at the top right with everything that is not in the bar at the bottom |
| `js/givencheck.js`, `js/views/given.js` | "Alles verschenkt?" from 27 December to 31 January: what I got for others is marked as given in one go; asked per device; test: `node js/givencheck.test.mjs` |
| `js/firststeps.js`, `js/views/startcard.js` | the first steps for somebody new (first wish, notices, home screen), until done or closed, kept per device; test: `node js/firststeps.test.mjs` |
| `js/desk.js`, `css/desktop.css`, `js/views/homedesk.js` | the layout for wide screens (from 1000 px): list and details side by side, the overview as one bento |
| `supabase/migrations/` | schema, access rules, functions, realtime/storage, ping |
| `supabase/tests/access_test.sql` | access checks, run as one statement; ends with `RESULT x/y passed` and rolls back |
| `supabase/tests/pulse_test.sql` | live hints: what the gifted person could find out from them; run the same way |
| `supabase/tests/position_test.sql` | the order of wishes, and what its numbers could tell the gifted person; run the same way |
| `supabase/tests/join_test.sql` | invitation links: nobody sees or becomes anything without an approval; run the same way |
| `js/feedback.js`, `js/views/feedback.js`, `js/views/tickets.js` | feedback like small tickets (migration 021): "Feedback geben" and "Meine Rückmeldungen" on the help page, a dot at the "?" when there is an answer, the list with status and answer for admins under "Verwaltung"; admins get a mail per new ticket (kind only, never the text) |
| `js/errors.js`, `js/reportrules.js`, `js/version.js` | unexpected errors (script errors, uncaught promises, failed server calls) reported by themselves, counted together and limited per device; what a report or a ticket may carry: the kind of page only (never whose list), "gift action" for everything about gifts, messages without quoted text, links, ids or addresses; a daily mail to the admins if there were any; test: `node js/reportrules.test.mjs`. `js/version.js` is the day of the last change, set with every change to main |
| `supabase/tests/feedback_test.sql` | tickets and error reports: nobody reads others' tickets, only admins answer, limits, the mail parts; run the same way |
| `supabase/tests/chat_circle_test.sql` | one chat per list and circle (migration 023): only members of that circle read, write and get a pulse, never the list owner; replies stay in their chat; run the same way |
| `supabase/tests/leave_circle_test.sql` | leaving a circle (migration 024): what becomes free (reservations, ideas, unpaid shares), paid shares stay, a reservation pot only for those who know owner and payer, what an admin is told beforehand; run the same way |
| `supabase/tests/caretakers_test.sql` | a child without a device and its caretakers (migration 025): only an admin sets them, they keep the child's wishes, pictures, order and photo as long as they share a circle with it, nobody else; the child never learns more than an owner; run the same way |
| `supabase/tests/news_test.sql` | news from an admin (migration 026): only admins write, change, translate and delete, everyone with a device reads them across all circles, everybody gets a pulse; run the same way |
| `supabase/tests/bought_test.sql` | "bought" for the shopping list (migration 027): only who reserved a wish or gets an idea ticks it and reads it, never other givers or the gifted person; only their own devices get a pulse; the tick goes when the reservation is released or the idea changes hands; run the same way |
| `supabase/tests/feedback_push_test.sql` | a push to the admins for new feedback (migration 028): only the device that wrote a fresh ticket takes it, once, apart from the mail; run the same way |
| `supabase/tests/my_prices_test.sql` | own prices and budgets for the shopping list (migration 029): only who gets a present notes its price, a budget in total or per person sharing a circle, and reads them, never other givers or the gifted person; only their own devices get a pulse; a price goes when the reservation is released or the idea changes hands; run the same way |
| `supabase/tests/voice_test.sql` | voice messages (migration 030): a recording lies in the author's folder of a chat they may write in, at most 3 MB and 30 uploads a day per device ('too many voice messages'); whoever reads the message hears it, never the list owner, nobody after deleting or leaving; leftovers for the daily clean-up in the mail function; run the same way |
| `supabase/tests/direct_messages_test.sql` | chats of two (migration 031): only the two read it, writing needs a shared circle (without one the chat stays readable), authors delete their own, no edits, replies only within the chat, recordings under `dm/<to>/<author>/` with the same daily limit, pulses only to the two, push `{ dm: id }` once; run the same way |
| `supabase/tests/dm_self_test.sql` | test chat with oneself (migration 032): only admins write to themselves (also without a circle), nobody else reads it, recordings under `dm/<me>/<me>/` with the same daily limit, no admin any more = readable but not writable, the push says "Testnachricht"; run the same way |
| `supabase/functions/notify/texts.ts` | the words of a push notice in the reader's language, never the text itself; test: `node supabase/functions/notify/texts.test.mjs` |
| `supabase/rollback/` | takes the migration with the same number back |
| `.github/workflows/keep-alive.yml` | pings the free project every 3 days so it does not pause |

## Develop

```
python -m http.server 8765 --directory .
```

Open `http://localhost:8765/`. Append `?as=name` to keep a separate sign-in per name in one browser
(handy for testing several people, or a parent managing a child's list).

Supabase linter warnings "security definer function executable by authenticated" are intentional:
every public function checks the caller itself (`private.me()`, `private.require_admin()`).
The `invites` table has RLS without policies on purpose (no direct access).
