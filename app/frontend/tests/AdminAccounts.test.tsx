import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import { AccountDetail } from "@/components/Admin/AccountDetail";
import { AccountList } from "@/components/Admin/AccountList";
import { AccountSearch } from "@/components/Admin/AccountSearch";

import { useAccountDetail } from "@/hooks/useDashboard";

const { create, remove, navigate, confirm } = vi.hoisted(() => ({
  create: vi.fn(),
  remove: vi.fn(),
  navigate: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  useNavigate: () => navigate,
}));
vi.mock("@/hooks/useAccount", () => ({
  useAccount: () => ({ data: { id: "self" } }),
}));
vi.mock("@/components/Feedback/FeedbackProvider", () => ({
  useConfirm: () => confirm,
  useNotify: () => vi.fn(),
}));
const detail = vi.hoisted(() => vi.fn());
const list = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client", () => ({
  client: {
    api: {
      v4: {
        accounts: {
          $get: list,
          $post: create,
          ":id": { $get: detail, $delete: remove },
        },
      },
    },
  },
}));
vi.mock("@/lib/auth-client", () => ({ authClient: {} }));
afterEach(() => {
  cleanup();
  list.mockReset();
  detail.mockReset();
});

function mount(searchOnly = false) {
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <AccountSearch
        searchOnly={searchOnly}
        action={(a) => <span>操作 {a.id}</span>}
      />
    </SWRConfig>,
  );
}
function page(n: number, count: number, id: string) {
  return Response.json({
    data: {
      items: [{ id, name: "同じ名前", profileCount: 3, role: "USER" }],
      totalCount: count,
      page: n,
      limit: 20,
    },
  });
}
it("paginates server results and resets to page one for a new search", async () => {
  list
    .mockResolvedValueOnce(page(1, 21, "first"))
    .mockResolvedValueOnce(page(2, 21, "second"))
    .mockResolvedValueOnce(page(1, 1, "target"));
  mount();
  await screen.findByText("操作 first");
  fireEvent.click(screen.getByRole("button", { name: "次へ" }));
  await screen.findByText("操作 second");
  fireEvent.change(screen.getByLabelText("アカウントを検索"), {
    target: { value: " travel_1 " },
  });
  fireEvent.click(screen.getByRole("button", { name: "検索" }));
  await screen.findByText("操作 target");
  expect(list.mock.calls.map(([arg]) => arg.query)).toEqual([
    { q: "", page: "1", limit: "20" },
    { q: "", page: "2", limit: "20" },
    { q: "travel_1", page: "1", limit: "20" },
  ]);
  expect(list.mock.calls[2][1]).toEqual({
    headers: { "X-Account-Id": "", "X-Profile-Id": "" },
  });
  expect(screen.queryByText("操作 second")).toBeNull();
});
it("does not request a Bot candidate list until a nonempty search and clears results on access loss", async () => {
  list
    .mockResolvedValueOnce(page(1, 1, "target"))
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  mount(true);
  expect(list).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("アカウントを検索"), {
    target: { value: "A" },
  });
  fireEvent.click(screen.getByRole("button", { name: "検索" }));
  await screen.findByText("操作 target");
  fireEvent.click(screen.getByRole("button", { name: "検索" }));
  await waitFor(() => expect(screen.queryByText("操作 target")).toBeNull());
  expect(screen.getByRole("alert")).toBeTruthy();
});

it("restores the directory position after a detail visit without populating Bot search", async () => {
  const renderView = (mode: string) => (
    <SWRConfig value={{ provider: () => new Map() }}>
      {mode !== "detail" && (
        <AccountSearch
          key={mode}
          searchOnly={mode === "bots"}
          action={(a) => <span>操作 {a.id}</span>}
        />
      )}
    </SWRConfig>
  );
  list
    .mockResolvedValueOnce(page(1, 20, "first"))
    .mockResolvedValueOnce(page(1, 21, "search"))
    .mockResolvedValueOnce(page(2, 21, "target"));
  const view = render(renderView("list"));
  await screen.findByText("操作 first");
  fireEvent.change(screen.getByLabelText("アカウントを検索"), {
    target: { value: "travel" },
  });
  fireEvent.click(screen.getByRole("button", { name: "検索" }));
  await screen.findByText("操作 search");
  fireEvent.click(screen.getByRole("button", { name: "次へ" }));
  await screen.findByText("操作 target");
  view.rerender(renderView("detail"));
  view.rerender(renderView("bots"));
  expect(screen.queryByText("操作 target")).toBeNull();
  expect(screen.queryByDisplayValue("travel")).toBeNull();
  view.rerender(renderView("list"));
  expect(screen.getByDisplayValue("travel")).toBeTruthy();
  expect(screen.getByText("操作 target")).toBeTruthy();
});

it("accepts only the requested account with a profile list", async () => {
  detail
    .mockResolvedValueOnce(Response.json({ data: { id: "user", name: "Me" } }))
    .mockResolvedValueOnce(
      Response.json({ data: { id: "user", profiles: [] } }),
    );
  const view = renderHook((id: string) => useAccountDetail(id), {
    initialProps: "me",
    wrapper: ({ children }) => (
      <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
    ),
  });
  await waitFor(() => expect(view.result.current.data).toBeNull());
  view.rerender("user");
  await waitFor(() => expect(view.result.current.data?.id).toBe("user"));
  expect(detail.mock.calls[1]).toEqual([
    { param: { id: "user" } },
    { headers: { "X-Account-Id": "", "X-Profile-Id": "" } },
  ]);
});

it("reloads the directory after creating and immediately deleting an account", async () => {
  const renderView = (selected: boolean) => (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 60000 }}>
      {selected ? <AccountDetail accountId="new" /> : <AccountList />}
    </SWRConfig>
  );
  const created = {
    id: "new",
    name: "Created",
    createdAt: "2026-01-01",
    profiles: [],
  };
  list
    .mockResolvedValueOnce(page(1, 1, "existing"))
    .mockResolvedValueOnce(page(1, 2, "new"))
    .mockResolvedValueOnce(page(1, 1, "existing"));
  create.mockResolvedValueOnce(Response.json({ data: created }));
  detail.mockResolvedValueOnce(Response.json({ data: created }));
  remove.mockResolvedValueOnce(Response.json({ data: { success: true } }));
  confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const view = render(renderView(false));
  await screen.findByText("existing");
  fireEvent.click(screen.getByText("新規作成"));
  fireEvent.change(screen.getByLabelText("表示名"), {
    target: { value: "Created" },
  });
  fireEvent.change(screen.getByLabelText("ユーザー名"), {
    target: { value: "created" },
  });
  fireEvent.click(screen.getByRole("button", { name: "作成" }));
  await screen.findByText("new");
  view.rerender(renderView(true));
  const button = await screen.findByText("アカウントを削除");
  fireEvent.click(button);
  await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith({
      to: "/admin/accounts",
      replace: true,
    }),
  );
  view.rerender(renderView(false));
  await screen.findByText("existing");
  expect(list).toHaveBeenCalledTimes(3);
  expect(screen.queryByText("new")).toBeNull();
});
