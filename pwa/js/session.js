// Dropbox session for the PWA: redirect sign-in (PKCE + state), account, status, sign-out.
import { createDropboxAuth, makePkce, buildAuthUrl } from "../lib/dropbox-auth.js";
import { createDropbox } from "../lib/dropbox.js";
import { createPending } from "../lib/dropbox-pending.js";
import { createAttachments } from "../lib/attachments.js";

const STATE = "pwaState"; // area key: createPending stores only verifier and mode
const ACCOUNT = "account";
const UNVERIFIED = "sessionUnverified"; // set while a sign-in has replaced the tokens but the cache has not been checked against the account yet

// wipeCache(): drop snippets and sync records, keep tokens/account. clearAll(): drop everything (sign-out).
export function createSession({ fetch, area, appKey, redirectUri, wipeCache, clearAll, store }) {
  const auth = createDropboxAuth({ fetch, area, appKey });
  const folder = createDropbox({ fetch, auth });
  const pending = createPending({ area });
  const dropPending = () => Promise.all([pending.clear(), area.remove(STATE)]);

  // Attachment operations (needs the app's store); linked = signed in with Dropbox.
  const attachments = store ? createAttachments({ folder, store, isLinked: () => auth.hasLink() }) : null;

  return {
    folder,
    attachments,

    // Returns the Dropbox authorize URL to navigate to.
    async begin() {
      const { verifier, challenge } = await makePkce();
      const state = crypto.randomUUID();
      await pending.begin(verifier, "link");
      await area.set({ [STATE]: state });
      return buildAuthUrl({ appKey, challenge, redirectUri, state });
    },

    // code and state come from the redirect URL. A network failure keeps the pending sign-in (retry with the same values);
    // any other failure drops it.
    async complete(code, state) {
      const p = await pending.get();
      if (!p) throw new Error("Sign-in expired, start again");
      const stored = (await area.get(STATE))[STATE];
      if (!state || state !== stored) {
        await dropPending();
        throw new Error("Sign-in state mismatch, start again");
      }
      await area.set({ [UNVERIFIED]: true });
      try {
        await auth.signIn(code, p.verifier, redirectUri);
      } catch (err) {
        await area.remove(UNVERIFIED); // the tokens were not replaced
        if (!err?.network) await dropPending();
        throw err;
      }
      await dropPending();
      // The cache belongs to the account that filled it. Keep it only when the new sign-in is provably the same
      // account (the "sign in again" path skips signOut); otherwise wipe it before anything is shown.
      const prev = (await area.get(ACCOUNT))[ACCOUNT];
      let acct = null;
      try { acct = await folder.account(); } catch { /* identity unknown: treated as a different account */ }
      try {
        if (!(prev && acct && prev.id && prev.id === acct.id)) await wipeCache();
      } catch (err) {
        await auth.clear(); // fail closed: never leave the new tokens linked next to another account's cache
        throw err;
      }
      if (acct) await area.set({ [ACCOUNT]: acct });
      else await area.remove(ACCOUNT);
      await area.remove(UNVERIFIED);
      return acct;
    },

    async status() {
      // A sign-in that was interrupted before its account check: the cache cannot be trusted, wipe it first.
      if ((await area.get(UNVERIFIED))[UNVERIFIED]) {
        await wipeCache();
        await area.remove(UNVERIFIED);
      }
      if (await auth.isInvalid()) return "reauth";
      return (await auth.hasLink()) ? "ok" : "signed-out";
    },

    async account() {
      return (await area.get(ACCOUNT))[ACCOUNT] ?? null;
    },

    // Wipes everything this app stored for the account.
    async signOut() {
      await auth.revoke();
      await auth.clear();
      await clearAll();
    },
  };
}
