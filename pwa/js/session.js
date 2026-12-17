// Dropbox session for the PWA: redirect sign-in (PKCE + state), account, status, sign-out.
import { createDropboxAuth, makePkce, buildAuthUrl } from "../lib/dropbox-auth.js";
import { createDropbox } from "../lib/dropbox.js";
import { createPending } from "../lib/dropbox-pending.js";

const STATE = "pwaState"; // area key: createPending stores only verifier and mode
const ACCOUNT = "account";

export function createSession({ fetch, area, db, appKey, redirectUri }) {
  const auth = createDropboxAuth({ fetch, area, appKey });
  const folder = createDropbox({ fetch, auth });
  const pending = createPending({ area });
  const dropPending = () => Promise.all([pending.clear(), area.remove(STATE)]);

  return {
    folder,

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
      try {
        await auth.signIn(code, p.verifier, redirectUri);
      } catch (err) {
        if (!err?.network) await dropPending();
        throw err;
      }
      await dropPending();
      // The cache belongs to the account that filled it. Keep it only when the new sign-in is provably the same
      // account (the "sign in again" path skips signOut); otherwise wipe it before anything is shown.
      const prev = (await area.get(ACCOUNT))[ACCOUNT];
      let acct = null;
      try { acct = await folder.account(); } catch { /* identity unknown: treated as a different account */ }
      if (!(prev && acct && prev.id && prev.id === acct.id)) {
        await db.clear();
        await area.remove("synced");
      }
      if (acct) await area.set({ [ACCOUNT]: acct });
      else await area.remove(ACCOUNT);
      return acct;
    },

    async status() {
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
      await db.clear();
      await Promise.all([area.remove(["synced", ACCOUNT]), dropPending()]);
    },
  };
}
