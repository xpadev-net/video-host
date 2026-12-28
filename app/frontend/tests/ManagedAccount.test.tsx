import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  adminModeAtom,
  selectedAccountIdAtom,
  selectedProfileIdAtom,
  uploadSelectionLockedAtom,
} from "@/atoms/SelectedAccount";
import { ManagedAccount } from "@/components/Admin/ManagedAccount";
import { useManagementLinks } from "@/components/Admin/ManagedLink";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  profiles: [
    { id: "a", name: "山田", username: "aaa", isDefault: true },
    { id: "b", name: "鈴木", username: "bbb", isDefault: false },
  ],
  error: false,
  allowed: true,
  pathname: "/admin/accounts/target/manage/videos",
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => mocks.navigate,
  useRouterState: () => mocks.pathname,
}));
vi.mock("@/hooks/useDashboard", () => ({
  useAccountDetail: (id: string) => ({
    data: mocks.allowed ? { id, name: "Target" } : null,
  }),
}));
vi.mock("@/hooks/useProfiles", () => ({
  useProfiles: () => ({ data: mocks.profiles, error: mocks.error }),
}));
vi.mock("@/components/Dashboard/AccountSwitcher", () => ({
  CreateProfileForm: () => <p>初期設定</p>,
}));

const initial = mocks.profiles;
beforeEach(() => {
  mocks.navigate.mockClear();
  mocks.profiles = initial;
  mocks.allowed = true;
  mocks.error = false;
  mocks.pathname = "/admin/accounts/target/manage/videos";
});
afterEach(cleanup);

function Content() {
  const links = useManagementLinks("videos");
  return (
    <div>
      <label>
        下書き
        <input />
      </label>
      <output>{JSON.stringify(links.edit("movie"))}</output>
    </div>
  );
}

function mount(requested?: string) {
  const store = createStore();
  store.set(selectedProfileIdAtom, "personal");
  store.set(adminModeAtom, true);
  const view = (profile?: string) => (
    <Provider store={store}>
      <ManagedAccount accountId="target" requested={profile}>
        <Content />
      </ManagedAccount>
    </Provider>
  );
  const result = render(view(requested));
  return {
    store,
    unmount: result.unmount,
    update: (profile?: string) => result.rerender(view(profile)),
  };
}
it("carries the selected profile on editor links and clears the target on exit", () => {
  const { store, unmount, update } = mount("b");
  expect(store.get(selectedAccountIdAtom)).toBe("target");
  expect(store.get(selectedProfileIdAtom)).toBe("b");
  expect(JSON.parse(screen.getByRole("status").textContent ?? "")).toEqual({
    to: "/admin/accounts/$accountId/manage/videos/$id/edit",
    params: { accountId: "target", id: "movie" },
    search: { profile: "b" },
  });
  update("a");
  expect(store.get(selectedProfileIdAtom)).toBe("a");
  unmount();
  expect(store.get(selectedAccountIdAtom)).toBeNull();
  expect(store.get(selectedProfileIdAtom)).toBeNull();
  store.set(adminModeAtom, false);
  expect(store.get(selectedProfileIdAtom)).toBe("personal");
});
it("does not render a stale profile or fall back to a different profile", () => {
  const { store, update } = mount("b");
  fireEvent.change(screen.getByLabelText("下書き"), {
    target: { value: "draft" },
  });
  mocks.error = true;
  update("b");
  expect(screen.getByDisplayValue("draft")).toBeTruthy();
  mocks.error = false;
  mocks.profiles = initial.slice(0, 1);
  update("b");
  expect(screen.queryByLabelText("下書き")).toBeNull();
  expect(store.get(selectedProfileIdAtom)).toBeNull();
  expect(mocks.navigate).not.toHaveBeenCalled();
  mocks.allowed = false;
  update("b");
  expect(store.get(selectedAccountIdAtom)).toBeNull();
});
it("pins a default only on an untargeted visit and supports the first profile", () => {
  const { update } = mount();
  expect(mocks.navigate).toHaveBeenCalledWith({
    to: ".",
    search: { profile: "a" },
    replace: true,
  });
  mocks.profiles = [];
  update();
  expect(screen.getByText("初期設定")).toBeTruthy();
  expect(screen.queryByLabelText("下書き")).toBeNull();
});
it("locks identity while uploading and leaves an editor before switching", () => {
  mocks.pathname += "/movie/edit";
  const { store, unmount } = mount("a");
  const select = screen.getByRole("combobox");
  act(() => store.set(uploadSelectionLockedAtom, true));
  expect(select.hasAttribute("disabled")).toBe(true);
  fireEvent.change(select, { target: { value: "b" } });
  expect(mocks.navigate).not.toHaveBeenCalled();
  act(() => store.set(uploadSelectionLockedAtom, false));
  fireEvent.change(select, { target: { value: "b" } });
  expect(mocks.navigate).toHaveBeenCalledWith({
    to: "/admin/accounts/$accountId/manage/profiles",
    params: { accountId: "target" },
    search: { profile: "b" },
  });
  act(() => store.set(adminModeAtom, false));
  unmount();
  expect(store.get(selectedProfileIdAtom)).toBe("personal");
});
