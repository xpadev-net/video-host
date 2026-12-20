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

it("restores a tab only for the same login and ignores old shared selections", () => {
  localStorage.setItem("dashboard-selected-profile", JSON.stringify("legacy"));
  const first = createStore();
  first.set(restoreLoginAtom, "one");
  expect(first.get(selectedProfileIdAtom)).toBeNull();
  first.set(adminModeAtom, true);
  first.set(selectedAccountIdAtom, "other");
  first.set(selectedProfileIdAtom, "p");
  const reload = createStore();
  reload.set(restoreLoginAtom, "one");
  expect(reload.get(selectionAtom)).toEqual(first.get(selectionAtom));
  reload.set(adminModeAtom, false);
  expect(reload.get(selectedAccountIdAtom)).toBeNull();
  expect(reload.get(selectedProfileIdAtom)).toBeNull();
  first.set(restoreLoginAtom, "two");
  expect(first.get(selectionAtom)).toMatchObject({
    admin: false,
    account: null,
    profile: null,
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
