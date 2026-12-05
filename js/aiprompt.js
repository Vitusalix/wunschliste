// "Vorlage für deine KI": a text to paste into one's own assistant (ChatGPT, Gemini, Claude …), so that the list it
// gives back fits "Ganze Liste übernehmen" without help (js/importlist.js: boxes, " – " between the parts, "Notiz:").
// Test: node js/aiprompt.test.mjs (the example lines in here must come out right).

export const AI_PROMPT = {
  de: `Hilf mir, meine Weihnachtswünsche für die Wunschliste unserer Familie zu sammeln.

Stell mir dazu ein paar kurze Fragen, immer nur eine auf einmal: wofür ich mich gerade interessiere, was ich mir schon länger wünsche, Größen und Farben, falls es um Kleidung geht, und welcher Preisrahmen passt. Schlag mir dann passende Wünsche vor und frag nach, welche ich behalten möchte.

Frag mich nicht nach meinem vollen Namen, meiner Adresse oder anderen persönlichen Daten, die du für die Wünsche nicht brauchst.

Gib am Ende nur die fertige Liste aus: ohne Einleitung, ohne Schluss, ohne Fettdruck, ohne Überschriften und ohne Codeblock. Genau in diesem Format, ein Wunsch pro Zeile:

- [ ] Wanderjacke – ca. 90 € – https://www.beispiel-shop.de/wanderjacke
  Notiz: Größe M, am liebsten in Dunkelgrün
- [ ] Kochbuch mit Suppen – ca. 20 €

Preis, Link und Notiz nur, wenn es sie gibt. Einen Link nur, wenn ich ihn dir gebe oder du dir ganz sicher bist, dass er stimmt; erfinde keine Links.`,

  en: `Help me collect my Christmas wishes for our family's wish list.

Ask me a few short questions for this, one at a time: what I am into right now, what I have wanted for a while, sizes and colors if it is about clothes, and which price range fits. Then suggest wishes that fit and ask which ones I want to keep.

Do not ask for my full name, my address or any other personal data you do not need for the wishes.

At the end, give only the finished list: no introduction, no closing words, no bold text, no headings and no code block. Exactly in this format, one wish per line:

- [ ] Hiking jacket – approx. 90 € – https://www.example-shop.com/hiking-jacket
  Note: size M, preferably dark green
- [ ] Soup cookbook – approx. 20 €

Price, link and note only if there are any. A link only if I give it to you or you are completely sure it is right; never make up links.`,
};

export const aiPrompt = (lang) => AI_PROMPT[lang === 'en' ? 'en' : 'de'];

// The lines of the example inside a prompt, as the assistant would give them back.
export const exampleLines = (prompt) => prompt.split('\n').filter((line) => /^\s*(?:- \[ \]|(?:Notiz|Note):)/.test(line));

// Copies the prompt. False if the browser does not let it (windows inside other apps often forbid it).
export async function copyPrompt(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* try the old way */ }
  const box = document.createElement('textarea');
  box.value = text;
  box.readOnly = true;
  box.className = 'visually-hidden';
  document.body.append(box);
  box.select();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch { /* then it has to be copied by hand */ }
  box.remove();
  return copied;
}
