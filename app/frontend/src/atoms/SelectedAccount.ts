import { atom } from "jotai";

type Selection = {
  login: string | null;
  account: string | null;
  profile: string | null;
  admin: boolean;
  choose: boolean;
};

const empty: Selection = {
  login: null,
  account: null,
  profile: null,
  admin: false,
  choose: false,
};
const key = "video-host:selection";
const current = atom(empty);

// Use the login session ID, never the cookie or bearer token. Storage is
// optional: requests always read the same live state as the UI.
export const selectionAtom = atom(
  (get) => get(current),
  (get, set, change: Partial<Selection>) => {
    const next = { ...get(current), ...change };
    set(current, next);
    try {
      if (next.login) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch {
      /* In-memory selection remains usable. */
    }
  },
);
export const restoreLoginAtom = atom(null, (get, set, login: string | null) => {
  if (login && get(current).login === login) return;
  if (login) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (saved?.login === login) {
        set(current, {
          login,
          admin: saved.admin === true,
          account:
            saved.admin === true && typeof saved.account === "string"
              ? saved.account
              : null,
          profile: typeof saved.profile === "string" ? saved.profile : null,
          choose: saved.choose === true,
        });
        return;
      }
    } catch {
      /* Ignore unavailable or invalid storage. */
    }
  }
  set(selectionAtom, { ...empty, login });
});

export const selectedAccountIdAtom = atom(
  (get) => get(current).account,
  (_get, set, account: string | null) =>
    set(selectionAtom, { account, profile: null, choose: false }),
);
type ProfileId = string | null;
export const selectedProfileIdAtom = atom(
  (get) => get(current).profile,
  (get, set, value: ProfileId | ((previous: ProfileId) => ProfileId)) => {
    const profile =
      typeof value === "function" ? value(get(current).profile) : value;
    set(selectionAtom, { profile, choose: profile === null });
  },
);
export const adminModeAtom = atom(
  (get) => get(current).admin,
  (get, set, admin: boolean) => {
    const delegated = get(current).account !== null;
    set(selectionAtom, {
      admin,
      ...(!admin && delegated
        ? { account: null, profile: null, choose: false }
        : {}),
    });
  },
);
export const uploadSelectionLockedAtom = atom(false);
