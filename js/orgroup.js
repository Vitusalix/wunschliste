// "This or that" wishes (supabase/migrations/015_or_group.sql): wishes of one list with the same or_group are
// options of one wish. A group with one visible wish left is shown as a normal wish.

// The other options of a wish, as far as the caller can see them (same list, same group), in list order.
export function orSiblings(wishes, wish) {
  if (!wish?.or_group) return [];
  return wishes.filter((w) => w.id !== wish.id && w.owner_id === wish.owner_id && w.or_group === wish.or_group);
}

// Joining wishes of my own list into one group: the first existing group among them wins (else freshId), and
// whole groups move along, so joining two groups makes one. Returns the group and every id to update.
export function orJoin(myWishes, ids, freshId) {
  const chosen = ids.map((id) => myWishes.find((w) => w.id === id)).filter(Boolean);
  const groups = new Set(chosen.map((w) => w.or_group).filter(Boolean));
  const group = chosen.find((w) => w.or_group)?.or_group ?? freshId;
  const all = new Set(chosen.map((w) => w.id));
  for (const w of myWishes) if (w.or_group && groups.has(w.or_group)) all.add(w.id);
  return { group, ids: [...all] };
}
