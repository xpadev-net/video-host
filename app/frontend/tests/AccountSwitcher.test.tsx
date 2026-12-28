import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminModeAtom,
  selectedAccountIdAtom,
  selectedProfileIdAtom,
  uploadSelectionLockedAtom,
} from "@/atoms/SelectedAccount";
import {
  AccountSwitcher,
  ProfileManagement,
} from "@/components/Dashboard/AccountSwitcher";

const mocks = vi.hoisted(() => ({
  role: "ADMIN",
  mutate: vi.fn(),
  create: vi.fn(),
  patch: vi.fn(),
  profiles: [] as { id: string; name: string; username: string }[],
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "account-a" } } }) },
}));
vi.mock("@/hooks/useAccount", () => ({
  useAccount: () => ({
    data: { id: "account-a", name: "Account A", role: mocks.role },
  }),
}));
vi.mock("@/hooks/useProfiles", () => ({
  useProfiles: () => ({ data: mocks.profiles, mutate: mocks.mutate }),
}));
vi.mock("@/hooks/useUser", () => ({
  useSelf: () => ({ data: mocks.profiles[0] ?? null, mutate: mocks.mutate }),
}));
vi.mock("@/lib/client", () => ({
  client: {
    api: {
      v4: {
        users: {
          me: { $patch: mocks.patch },
          profiles: { $post: mocks.create },
        },
      },
    },
  },
}));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.profiles = [];
  mocks.role = "ADMIN";
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});
describe("profile-independent account navigation", () => {
  it("lets an administrator with zero profiles reach account management", () => {
    mocks.role = "ADMIN";
    render(
      <Provider store={createStore()}>
        <AccountSwitcher />
      </Provider>,
    );
    expect(screen.queryByLabelText("管理モード")).toBeNull();
    expect(screen.queryByLabelText("表示アカウント")).toBeNull();
    expect(
      screen.getByRole("link", { name: "システム管理" }).getAttribute("href"),
    ).toBe("/admin");
  });
  it("does not show account administration to ordinary accounts", () => {
    mocks.role = "USER";
    render(
      <Provider store={createStore()}>
        <AccountSwitcher />
      </Provider>,
    );
    expect(screen.queryByRole("link", { name: "システム管理" })).toBeNull();
  });
  it("releases creation progress after selecting another existing profile", async () => {
    mocks.role = "USER";
    mocks.profiles = [
      { id: "profile-a", name: "A", username: "aaa" },
      { id: "profile-b", name: "B", username: "bbb" },
    ];
    let finish!: (value: unknown) => void;
    mocks.create.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const store = createStore();
    store.set(selectedProfileIdAtom, "profile-a");
    render(
      <Provider store={store}>
        <AccountSwitcher />
      </Provider>,
    );
    fireEvent.change(screen.getByLabelText("プロフィール表示名"), {
      target: { value: "New" },
    });
    fireEvent.change(screen.getByLabelText("プロフィールユーザー名"), {
      target: { value: "newprofile" },
    });
    fireEvent.click(screen.getByRole("button", { name: "プロフィールを追加" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    fireEvent.change(screen.getByLabelText("プロフィール"), {
      target: { value: "profile-b" },
    });
    await act(async () => {
      finish({
        ok: true,
        json: async () => ({
          data: { id: "created-profile", name: "New", username: "newprofile" },
        }),
      });
    });
    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: "プロフィールを追加" })
          .hasAttribute("disabled"),
      ).toBe(false),
    );
    expect(store.get(selectedProfileIdAtom)).toBe("profile-b");
  });
  it("blocks account and profile changes while upload state is active", () => {
    mocks.profiles = [{ id: "profile-a", name: "A", username: "aaa" }];
    const store = createStore();
    store.set(selectedProfileIdAtom, "profile-a");
    store.set(uploadSelectionLockedAtom, true);
    render(
      <Provider store={store}>
        <AccountSwitcher />
      </Provider>,
    );
    expect(screen.getByLabelText("プロフィール").hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.queryByRole("link", { name: "システム管理" })).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "プロフィールを追加" })
        .hasAttribute("disabled"),
    ).toBe(true);
    fireEvent.change(screen.getByLabelText("プロフィール"), {
      target: { value: "" },
    });
    expect(store.get(selectedAccountIdAtom)).toBeNull();
    expect(store.get(selectedProfileIdAtom)).toBe("profile-a");
  });
  it("does not select a created profile after its switcher has unmounted", async () => {
    mocks.role = "USER";
    mocks.profiles = [{ id: "profile-a", name: "A", username: "aaa" }];
    let finish!: (value: unknown) => void;
    mocks.create.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const store = createStore();
    store.set(selectedProfileIdAtom, "profile-a");
    const view = render(
      <Provider store={store}>
        <AccountSwitcher />
      </Provider>,
    );
    fireEvent.change(screen.getByLabelText("プロフィール表示名"), {
      target: { value: "New" },
    });
    fireEvent.change(screen.getByLabelText("プロフィールユーザー名"), {
      target: { value: "newprofile" },
    });
    fireEvent.click(screen.getByRole("button", { name: "プロフィールを追加" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    view.unmount();
    store.set(adminModeAtom, true);
    store.set(selectedAccountIdAtom, "other-account");
    store.set(selectedProfileIdAtom, "other-profile");
    await act(async () => {
      finish({
        ok: true,
        json: async () => ({
          data: { id: "created-profile", name: "New", username: "newprofile" },
        }),
      });
    });
    expect(store.get(selectedProfileIdAtom)).toBe("other-profile");
    expect(store.get(selectedAccountIdAtom)).toBe("other-account");
  });
});

describe("dashboard profiles", () => {
  it("offers creation and saves the selected display name in the main area", async () => {
    mocks.profiles = [{ id: "p", name: "Owner", username: "owner" }];
    mocks.patch.mockResolvedValueOnce({ ok: true });
    const store = createStore();
    store.set(selectedProfileIdAtom, "p");
    render(
      <Provider store={store}>
        <ProfileManagement />
      </Provider>,
    );
    expect(screen.queryByLabelText("表示アカウント")).toBeNull();
    expect(
      screen.getByRole("button", { name: "プロフィールを追加" }),
    ).toBeTruthy();
    fireEvent.change(
      screen.getByLabelText("表示名", { selector: "#profile-name" }),
      { target: { value: " Edited " } },
    );
    fireEvent.click(screen.getByRole("button", { name: "プロフィールを保存" }));
    await screen.findByText("保存しました");
    expect(mocks.patch).toHaveBeenCalledWith(
      { json: { name: "Edited", visibility: "PUBLIC" } },
      { headers: { "X-Profile-Id": "p" } },
    );
    expect(mocks.mutate).toHaveBeenCalledTimes(2);
  });
});
