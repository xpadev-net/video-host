import { getDefaultStore } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import {
  adminModeAtom,
  restoreLoginAtom,
  selectedAccountIdAtom,
  selectedProfileIdAtom,
} from "@/atoms/SelectedAccount";
import { client } from "@/lib/client";

const store = getDefaultStore();
const request = vi.fn(
  async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(),
);
function setup() {
  vi.stubGlobal("fetch", request);
  store.set(restoreLoginAtom, "test-login");
  store.set(selectedProfileIdAtom, "personal");
}

const profile = () => client.api.v4.users.me.$get();
const headers = () => new Headers(request.mock.lastCall?.[1]?.headers);
afterEach(() => {
  vi.unstubAllGlobals();
  request.mockClear();
  store.set(restoreLoginAtom, null);
  history.replaceState({}, "", "/");
});

it("requires a verified admin selection and an admin route before elevating", async () => {
  setup();
  history.replaceState({}, "", "/admin/accounts");
  await profile();
  expect(headers().has("X-Admin-Mode")).toBe(false);
  store.set(adminModeAtom, true);
  store.set(selectedAccountIdAtom, "target");
  store.set(selectedProfileIdAtom, "delegated");
  await profile();
  expect(headers().get("X-Admin-Mode")).toBe("true");
  expect(headers().get("X-Account-Id")).toBe("target");
  expect(headers().get("X-Profile-Id")).toBe("delegated");
  await client.api.v4.accounts.me.$get(
    {},
    {
      headers: {
        "X-Admin-Mode": "false",
        "X-Account-Id": "",
        "X-Profile-Id": "",
      },
    },
  );
  expect(headers().has("X-Account-Id")).toBe(false);
  expect(headers().has("X-Profile-Id")).toBe(false);
  expect(headers().get("X-Admin-Mode")).toBe("false");
  history.replaceState({}, "", "/dashboard");
  await profile();
  expect(headers().has("X-Admin-Mode")).toBe(false);
  expect(headers().has("X-Account-Id")).toBe(false);
  expect(headers().has("X-Profile-Id")).toBe(false);
  store.set(adminModeAtom, false);
  await profile();
  expect(headers().get("X-Profile-Id")).toBe("personal");
});

it("rejects a delayed delegated request from the personal dashboard", async () => {
  setup();
  history.replaceState({}, "", "/dashboard");
  await expect(
    client.api.v4.users.me.$get(
      {},
      { headers: { "X-Account-Id": "target", "X-Profile-Id": "delegated" } },
    ),
  ).rejects.toThrow("管理対象");
  expect(request).not.toHaveBeenCalled();
});
