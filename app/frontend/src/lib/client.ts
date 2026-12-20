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
  if (
    getDefaultStore().get(selectionAtom).admin &&
    !headers.has("X-Admin-Mode")
  )
    headers.set("X-Admin-Mode", "true");
  if (headers.has("X-Profile-Id")) {
    if (!headers.get("X-Profile-Id")) headers.delete("X-Profile-Id");
  } else {
    const profileId = getSelectedProfileId();
    if (profileId) headers.set("X-Profile-Id", profileId);
  }
  if (!headers.has("X-Account-Id")) {
    const accountId = getSelectedAccountId();
    if (accountId) headers.set("X-Account-Id", accountId);
  }
  return fetch(input, {
    ...requestInit,
    headers,
    credentials: "include",
  });
};

export const client = hc<AppRouter>(ApiEndpoint, { fetch: customFetch });
