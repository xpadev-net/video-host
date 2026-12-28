import type { AppRouter } from "@video-host/backend";
import { hc } from "hono/client";
import { getDefaultStore } from "jotai";
import {
  selectedAccountIdAtom,
  selectedProfileIdAtom,
  selectionAtom,
} from "@/atoms/SelectedAccount";
import { ApiEndpoint } from "@/contexts/env";

export const getSelectedProfileId = () =>
  getDefaultStore().get(selectedProfileIdAtom);
export const getSelectedAccountId = () =>
  getDefaultStore().get(selectedAccountIdAtom);

const customFetch = (input: RequestInfo | URL, requestInit?: RequestInit) => {
  const headers = new Headers(requestInit?.headers);
  const selection = getDefaultStore().get(selectionAtom);
  // Router transitions can change the address before the previous subtree
  // unmounts. Never promote a personal request based on the URL alone.
  const inAdmin =
    selection.admin &&
    typeof window !== "undefined" &&
    (window.location.pathname === "/admin" ||
      window.location.pathname.startsWith("/admin/"));
  const scoped = inAdmin && headers.get("X-Admin-Mode") !== "false";
  if (
    !scoped &&
    (headers.get("X-Account-Id") || headers.get("X-Admin-Mode") === "true")
  ) {
    return Promise.reject(new Error("管理対象が変更されました"));
  }
  if (scoped) headers.set("X-Admin-Mode", "true");
  if (
    !headers.has("X-Profile-Id") &&
    selection.profile &&
    (scoped || !selection.admin)
  ) {
    headers.set("X-Profile-Id", selection.profile);
  }
  if (scoped && !headers.has("X-Account-Id") && selection.account) {
    headers.set("X-Account-Id", selection.account);
  }
  if (!headers.get("X-Profile-Id")) headers.delete("X-Profile-Id");
  if (!headers.get("X-Account-Id")) headers.delete("X-Account-Id");
  return fetch(input, {
    ...requestInit,
    headers,
    credentials: "include",
  });
};

export const client = hc<AppRouter>(ApiEndpoint, { fetch: customFetch });
