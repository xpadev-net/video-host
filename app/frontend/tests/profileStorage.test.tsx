import { createStore } from "jotai";
import { afterEach, expect, it } from "vitest";
import {
  adminModeAtom,
  restoreLoginAtom,
  selectedAccountIdAtom,
  selectedProfileIdAtom,
  selectionAtom,
} from "@/atoms/SelectedAccount";
import { historyForSelectionAtom } from "@/atoms/WatchedHistory";

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

it("remembers the personal profile for the same login but keeps tabs and administration isolated", () => {
  localStorage.setItem("dashboard-selected-profile", JSON.stringify("legacy"));
  const first = createStore();
  first.set(restoreLoginAtom, "one");
  expect(first.get(selectedProfileIdAtom)).toBeNull();
  first.set(selectedProfileIdAtom, "my-profile");
  first.set(adminModeAtom, true);
  expect(first.get(selectedProfileIdAtom)).toBeNull();
  first.set(selectedAccountIdAtom, "other");
  first.set(selectedProfileIdAtom, "p");

  const reload = createStore();
  reload.set(restoreLoginAtom, "one");
  expect(reload.get(selectionAtom)).toEqual({
    login: "one",
    admin: false,
    account: null,
    profile: "my-profile",
    choose: false,
  });
  first.set(adminModeAtom, false);
  expect(first.get(selectionAtom)).toEqual(reload.get(selectionAtom));

  // A fresh tab has no sessionStorage, so it restores the remembered personal
  // profile instead of the administration or delegated selection.
  sessionStorage.clear();
  const freshTab = createStore();
  freshTab.set(restoreLoginAtom, "one");
  expect(freshTab.get(selectionAtom)).toEqual({
    login: "one",
    admin: false,
    account: null,
    profile: "my-profile",
    choose: false,
  });

  // A selection changed in one tab stays local to that tab's session.
  const otherTab = createStore();
  otherTab.set(restoreLoginAtom, "one");
  otherTab.set(selectedProfileIdAtom, "q");
  expect(otherTab.get(selectedProfileIdAtom)).toBe("q");
  expect(first.get(selectedProfileIdAtom)).toBe("my-profile");
  expect(reload.get(selectedProfileIdAtom)).toBe("my-profile");

  const nextLogin = createStore();
  nextLogin.set(restoreLoginAtom, "two");
  expect(nextLogin.get(selectionAtom)).toEqual({
    login: "two",
    admin: false,
    account: null,
    profile: null,
    choose: false,
  });
});

it("does not persist delegated account or admin selections", () => {
  const first = createStore();
  first.set(restoreLoginAtom, "one");
  first.set(adminModeAtom, true);
  first.set(selectedAccountIdAtom, "other");
  first.set(selectedProfileIdAtom, "delegated-profile");
  sessionStorage.clear();
  const reload = createStore();
  reload.set(restoreLoginAtom, "one");
  expect(reload.get(selectionAtom)).toEqual({
    login: "one",
    admin: false,
    account: null,
    profile: null,
    choose: false,
  });
});

it("isolates history by profile and mode even for delayed player cleanup", () => {
  const store = createStore();
  store.set(selectedProfileIdAtom, "first");
  const old = store.get(historyForSelectionAtom);
  store.set(selectedProfileIdAtom, "second");
  const current = store.get(historyForSelectionAtom);
  const entry = {
    movieId: "m",
    title: "private",
    duration: 20,
    watched: 10,
    updatedAt: 1,
    thumbnailUrl: null,
  };
  store.set(old, { m: entry });
  expect(store.get(current)).toEqual({});
  store.set(selectedProfileIdAtom, "first");
  store.set(adminModeAtom, true);
  const privileged = store.get(historyForSelectionAtom);
  const unsubscribe = store.sub(privileged, () => {});
  expect(store.get(privileged)).toEqual({});
  unsubscribe();
  store.set(adminModeAtom, false);
  const own = store.get(historyForSelectionAtom);
  // The video player can be the first writer after switching back, even
  // without a mounted reader such as a thumbnail or the history page.
  store.set(own, (history) => ({
    ...history,
    n: { ...entry, movieId: "n", updatedAt: 2 },
  }));
  const stop = store.sub(own, () => {});
  expect(store.get(own).m.title).toBe("private");
  expect(store.get(own).n.movieId).toBe("n");
  stop();
});

it("discards legacy stored administration before personal browsing", () => {
  sessionStorage.setItem(
    "video-host:selection",
    JSON.stringify({
      login: "one",
      admin: true,
      account: "other",
      profile: "foreign",
    }),
  );
  const store = createStore();
  store.set(restoreLoginAtom, "one");
  expect(store.get(selectionAtom)).toMatchObject({
    admin: false,
    account: null,
    profile: null,
  });
  expect(sessionStorage.getItem("video-host:selection")).not.toContain(
    "foreign",
  );
});
