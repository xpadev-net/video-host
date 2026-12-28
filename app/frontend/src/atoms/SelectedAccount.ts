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
const rememberedProfileKey = "video-host:remembered-profile";
const current = atom(empty);

const readRememberedProfile = (login: string): string | null => {
  try {
    const saved = JSON.parse(
      localStorage.getItem(rememberedProfileKey) ?? "null",
    );
    if (saved?.login === login && typeof saved.profile === "string") {
      return saved.profile;
    }
  } catch {
    /* Ignore unavailable or invalid storage. */
  }
  return null;
};

// Use the login session ID, never the cookie or bearer token. Storage is
// optional: requests always read the same live state as the UI. The active
// tab's selection stays in sessionStorage; only the profile choice is also
// remembered for a fresh tab/window on the same login. Admin mode and
// delegated accounts are never restored across tabs.
export const selectionAtom = atom(
  (get) => get(current),
  (get, set, change: Partial<Selection>) => {
    const next = { ...get(current), ...change };
    set(current, next);
    try {
      if (next.login) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
      if (!next.login) {
        localStorage.removeItem(rememberedProfileKey);
      } else if (next.account === null) {
        if (next.profile) {
          localStorage.setItem(
            rememberedProfileKey,
            JSON.stringify({ login: next.login, profile: next.profile }),
          );
        } else if (next.choose) {
          localStorage.removeItem(rememberedProfileKey);
        }
      }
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
    const rememberedProfile = readRememberedProfile(login);
    if (rememberedProfile) {
      set(selectionAtom, {
        ...empty,
        login,
        profile: rememberedProfile,
      });
      return;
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
