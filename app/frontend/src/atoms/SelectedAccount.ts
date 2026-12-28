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
const personal = atom(empty);
const administration = atom<Selection | null>(null);

// Keep the personal profile intact while managing another account. Only
// personal selections may survive a reload, scoped to the same login.
export const selectionAtom = atom(
  (get) => get(administration) ?? get(personal),
  (get, set, change: Partial<Omit<Selection, "admin">>) => {
    const admin = get(administration);
    if (admin) {
      set(administration, { ...admin, ...change });
      return;
    }
    const next = { ...get(personal), ...change };
    set(personal, next);
    if (next.account) return;
    try {
      if (next.login) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch {
      /* In-memory selection remains usable. */
    }
  },
);

export const restoreLoginAtom = atom(null, (get, set, login: string | null) => {
  set(administration, null);
  if (login && get(personal).login === login) return;
  if (login) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      // Discard a pre-migration delegated selection, including its profile.
      if (saved?.login === login && !saved.admin && !saved.account) {
        set(personal, {
          ...empty,
          login,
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
  (get) => get(selectionAtom).account,
  (_get, set, account: string | null) =>
    set(selectionAtom, { account, profile: null, choose: false }),
);
type ProfileId = string | null;
export const selectedProfileIdAtom = atom(
  (get) => get(selectionAtom).profile,
  (get, set, value: ProfileId | ((previous: ProfileId) => ProfileId)) => {
    const profile =
      typeof value === "function" ? value(get(selectionAtom).profile) : value;
    set(selectionAtom, { profile, choose: profile === null });
  },
);
export const adminModeAtom = atom(
  (get) => get(administration) !== null,
  (get, set, admin: boolean) => {
    set(
      administration,
      admin ? { ...empty, login: get(personal).login, admin: true } : null,
    );
  },
);
export const uploadSelectionLockedAtom = atom(false);
