// Who pays what of a shared present (017_costs.sql). Pure functions, so they can be tested without a server.
// A pot: { id, payer_id, total_cents, payer_in, shares: [{ person_id, cents, settled_at, settled_by }] }.
// Fixed amounts first, the rest in equal parts for everyone else in (and the payer, if payer_in). Whole cents only:
// the others pay the rounded-down part, the payer carries what is left over.

export function splitPot(pot) {
  const shares = pot.shares || [];
  const fixed = shares.filter((s) => s.cents != null).reduce((sum, s) => sum + s.cents, 0);
  const equal = shares.filter((s) => s.cents == null).length + (pot.payer_in ? 1 : 0);
  const rest = Math.max(0, pot.total_cents - fixed);
  const part = equal ? Math.floor(rest / equal) : 0;
  const lines = shares.map((s) => ({
    person_id: s.person_id,
    cents: s.cents != null ? s.cents : part,
    fixed: s.cents != null,
    settled_at: s.settled_at || null,
  }));
  const others = lines.reduce((sum, l) => sum + l.cents, 0);
  return { payer_id: pot.payer_id, payer_cents: Math.max(0, pot.total_cents - others), part, lines };
}

const EURO = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const EURO_WHOLE = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

// 6000 -> "60 €", 1250 -> "12,50 €"
export function euro(cents) {
  return (cents % 100 ? EURO : EURO_WHOLE).format(cents / 100);
}

// What someone typed as an amount, in cents: "60", "60,5", "12.50 €", "1.234,56". Empty is null, nonsense is NaN.
export function parseCents(text) {
  const typed = String(text ?? '').replace(/€|euro?/gi, '').replace(/\s/g, '');
  if (!typed) return null;
  const raw = typed.replace(/[.,]-*$/, ''); // "39,-" and "39." are 39 €
  if (!/^\d[\d.,]*$/.test(raw)) return NaN;
  const sep = Math.max(raw.lastIndexOf(','), raw.lastIndexOf('.'));
  const decimals = sep >= 0 ? raw.length - sep - 1 : 0;
  if (sep >= 0 && decimals <= 2) {
    return Number(raw.slice(0, sep).replace(/[.,]/g, '')) * 100 + Number(raw.slice(sep + 1).padEnd(2, '0'));
  }
  return Number(raw.replace(/[.,]/g, '')) * 100; // "1.234" is a thousand
}

// Everything between me and others, line by line, never set off against each other (Vitus, 05.12.).
// Returns { pay: [{ person_id, open, lines }], get: [...] }: whom I pay, who pays me; open = what is not ticked off yet.
export function moneyOf(pots, me) {
  const pay = new Map();
  const get = new Map();
  const add = (map, person, line) => {
    if (!map.has(person)) map.set(person, { person_id: person, open: 0, lines: [] });
    const entry = map.get(person);
    entry.lines.push(line);
    if (!line.settled_at) entry.open += line.cents;
  };
  for (const pot of pots) {
    const { lines } = splitPot(pot);
    for (const line of lines) {
      const item = { pot, person_id: line.person_id, cents: line.cents, settled_at: line.settled_at };
      if (line.person_id === me && pot.payer_id && pot.payer_id !== me) add(pay, pot.payer_id, item);
      else if (pot.payer_id === me && line.person_id !== me) add(get, line.person_id, item);
    }
  }
  const sorted = (map) => [...map.values()].sort((a, b) => b.open - a.open);
  return { pay: sorted(pay), get: sorted(get) };
}
