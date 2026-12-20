import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import {
  adminModeAtom,
  selectedProfileIdAtom,
  uploadSelectionLockedAtom,
} from "@/atoms/SelectedAccount";
import { AuthButton } from "@/components/App/Header/Auth";

const route = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    activeOptions,
    children,
  }: {
    to: string;
    activeOptions?: { exact?: boolean };
    children: React.ReactNode;
  }) => (
    <a
      href={to}
      aria-current={
        (
          activeOptions?.exact
            ? route.pathname === to
            : route.pathname.startsWith(to)
        )
          ? "page"
          : undefined
      }
    >
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useRouterState: () => route.pathname,
}));
vi.mock("@/components/Feedback/FeedbackProvider", () => ({
  useNotify: () => vi.fn(),
}));
vi.mock("@/hooks/useAccount", () => ({
  useAccount: () => ({ data: { role: "ADMIN" } }),
}));
vi.mock("@/hooks/useProfiles", () => ({
  useProfiles: () => ({
    data: [
      { id: "a", name: "Alice", username: "alice", isDefault: true },
      { id: "b", name: "Bob", username: "bob" },
    ],
  }),
}));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { name: "Admin" } } }) },
}));
afterEach(() => {
  cleanup();
  route.pathname = "/";
});
function setup(locked = false) {
  const store = createStore();
  store.set(selectedProfileIdAtom, "a");
  store.set(uploadSelectionLockedAtom, locked);
  render(
    <Provider store={store}>
      <AuthButton />
    </Provider>,
  );
  const button = screen.getByRole("button", { name: /アカウントメニュー/ });
  fireEvent.click(button);
  return { button, store };
}
it.each(["/dashboard", "/dashboard/"])(
  "omits the redundant shortcut on %s",
  (path) => {
    route.pathname = path;
    setup();
    expect(screen.queryByRole("link", { name: "ダッシュボード" })).toBeNull();
  },
);
it("keeps the dashboard shortcut inactive on subpages", () => {
  route.pathname = "/dashboard/videos";
  setup();
  const link = screen.getByRole("link", { name: "ダッシュボード" });
  expect(link.getAttribute("href")).toBe("/dashboard");
  expect(link.hasAttribute("aria-current")).toBe(false);
});
it("switches identity and admin mode explicitly from the account dropdown", () => {
  const { button, store } = setup();
  expect(
    screen
      .getByRole("button", { name: /Alice.*既定/ })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: /Bob/ }));
  expect(store.get(selectedProfileIdAtom)).toBe("b");
  expect(button.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(button);
  fireEvent.click(screen.getByRole("button", { name: /管理モード/ }));
  expect(store.get(adminModeAtom)).toBe(true);
});
it("respects the upload lock and closes on Escape and outside presses", () => {
  const { button, store } = setup(true);
  fireEvent.click(screen.getByRole("button", { name: /Bob/ }));
  fireEvent.click(screen.getByRole("button", { name: /管理モード/ }));
  expect(store.get(selectedProfileIdAtom)).toBe("a");
  expect(store.get(adminModeAtom)).toBe(false);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(document.activeElement).toBe(button);
  expect(screen.queryByText("ログアウト")).toBeNull();
  fireEvent.click(button);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByText("ログアウト")).toBeNull();
});
