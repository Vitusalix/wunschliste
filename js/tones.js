// Which of the seven colors a person has (css/theme-edel.css: tone-0 to tone-6): avatar, ribbons, name in the chat.
// Everyone starts with the color their name gives. If somebody who was here earlier has it already, they get the next
// one that is least used, so up to seven people never share a color. Tested in js/tones.test.mjs.
const COUNT = 7;

const wished = (name) => {
  let hash = 0;
  for (const ch of name || '?') hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return hash % COUNT;
};

// names in the order the people joined -> Map(name -> 0..6)
export function assignTones(names) {
  const tones = new Map();
  const used = Array(COUNT).fill(0);
  for (const name of names) {
    if (tones.has(name)) continue;
    const least = Math.min(...used);
    let tone = wished(name);
    while (used[tone] > least) tone = (tone + 1) % COUNT;
    used[tone] += 1;
    tones.set(name, tone);
  }
  return tones;
}

let tones = new Map();
export function setPeople(persons) { tones = assignTones(persons.map((p) => p.display_name)); } // js/store.js, on every load
export const toneOf = (name) => `tone-${tones.get(name) ?? wished(name)}`;
