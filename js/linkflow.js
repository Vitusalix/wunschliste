// Making a personal link, in an order in which it can never get lost: the old link is dead from the moment the new one
// exists, and the server tells it only this once. So: create it, sign this device in with it if it is the own link (the
// server has just signed the device out if it hung on the old one), show it, and only then reload the lists.
// No browser access in here, so that every order can be tested: node js/linkflow.test.mjs

export const SIGN_IN_WAIT = 4000; // the link does not wait longer than this for the sign-in

// create(person, own)  resolves with the code, or with nothing if it was called off or went wrong
// signIn(code)         signs this device in, rejects if that fails
// show(person, code, signedIn, retry)  shows the link at once and returns update(signedIn); retry() tells if it worked
//                      signedIn: null = someone else's link, true, false, or 'late' = still trying
// reload()             may fail without harm, then reloadFailed() is called
// wait()               somebody tapped while another link is being made
export function makeLinkFlow({ create, signIn, show, reload, reloadFailed, wait, limit = SIGN_IN_WAIT }) {
  let running = false;
  let signingIn = false; // a second own link now would make the first sign-in fail

  const trySignIn = async (code) => {
    signingIn = true;
    try {
      await signIn(code);
      return true;
    } catch {
      return false;
    } finally {
      signingIn = false;
    }
  };
  const refresh = async () => {
    try {
      await reload();
    } catch {
      reloadFailed();
    }
  };

  return async (person, own) => {
    if (running || (own && signingIn)) {
      wait();
      return;
    }
    running = true;
    let signing = null;
    let signedIn = null;
    let update = null;
    try {
      const code = await create(person, own);
      if (!code) return;
      if (own) {
        signing = trySignIn(code);
        signedIn = await Promise.race([signing, new Promise((resolve) => setTimeout(resolve, limit, 'late'))]);
      }
      update = show(person, code, signedIn, async () => {
        const ok = await trySignIn(code);
        update(ok);
        if (ok) await refresh();
        return ok;
      });
    } finally {
      running = false;
    }
    if (signedIn === 'late') {
      signedIn = await signing;
      update(signedIn);
    }
    if (signedIn !== false) await refresh(); // not signed in: the server would refuse, and the link says what to do
  };
}
