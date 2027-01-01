// Hand-offs between views: open a chat with a wish attached, or jump to a wish in its list.
const pending = { chatWish: null, focusWish: null };

function go(hash) {
  if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function chatAbout(ownerId, wishId) {
  pending.chatWish = { ownerId, wishId };
  go(`#/p/${ownerId}/chat`);
}

export function takeChatWish(ownerId) {
  const item = pending.chatWish;
  pending.chatWish = null;
  return item && item.ownerId === ownerId ? item.wishId : null;
}

export function showWish(ownerId, wishId) {
  pending.focusWish = wishId;
  go(`#/p/${ownerId}`);
}

// Scrolls the wish card into view and lets it glow briefly (after the list is on screen). Says which wish it is, or null.
export function focusPendingWish() {
  const wishId = pending.focusWish;
  pending.focusWish = null;
  if (!wishId) return null;
  requestAnimationFrame(() => {
    const card = document.getElementById(`w-${wishId}`);
    if (!card) return;
    card.closest('details')?.setAttribute('open', '');
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    card.classList.add('flash');
    setTimeout(() => card.classList.remove('flash'), 1800);
  });
  return wishId;
}
