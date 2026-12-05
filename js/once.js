// Adding several wishes at once, but never twice: the wishes can arrive although the answer gets lost on the way.
// `known` are the ids of the wishes that were there before the first try; everything else with the same text came from it.

// The own wishes the owner sees: not the deleted ones, not the gifted ones.
export const ownWishes = (wishes, owner) => wishes.filter((w) => w.owner_id === owner && !w.deleted_at && !w.gifted_at);

export function knownIds(wishes, owner) {
  return ownWishes(wishes, owner).map((w) => w.id);
}

// One entry per row: the wish that has already arrived for it, or null. Two equal rows need two wishes.
export function arrivedWishes(rows, known, wishes, owner) {
  const left = ownWishes(wishes, owner).filter((w) => !known.includes(w.id));
  return rows.map((row) => {
    const at = left.findIndex((w) => w.title === row.title
      && (w.url ?? null) === (row.url ?? null) && (w.price ?? null) === (row.price ?? null)
      && (w.note ?? null) === (row.note ?? null));
    return at < 0 ? null : left.splice(at, 1)[0];
  });
}
