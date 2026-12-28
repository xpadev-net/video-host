import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { adminModeAtom } from "@/atoms/SelectedAccount";
import { BotManager } from "@/components/Dashboard/BotManager";

const mocks = vi.hoisted(() => ({
  role: "USER",
  issue: vi.fn(),
  assign: vi.fn(),
  get: vi.fn(),
}));
vi.mock("@/hooks/useAccount", () => ({
  useAccount: () => ({ data: { id: "a", role: mocks.role } }),
}));
vi.mock("@/hooks/useDashboard", () => ({
  systemRequest: { headers: { "X-Account-Id": "", "X-Profile-Id": "" } },
  useAccounts: (query: string | null) => ({
    data: query
      ? {
          items: [
            { id: "a", name: "A", profileCount: 1 },
            { id: "another", name: "A", profileCount: 1 },
          ],
          totalCount: 2,
          page: 1,
          limit: 20,
        }
      : undefined,
  }),
}));
vi.mock("@/components/Feedback/FeedbackProvider", () => ({
  useConfirm: () => vi.fn(),
}));
vi.mock("@/lib/client", () => ({
  client: {
    api: {
      v4: {
        bots: {
          $get: mocks.get,
          ":botId": {
            managers: { ":accountId": { $put: mocks.assign } },
            credentials: { $post: mocks.issue },
          },
        },
      },
    },
  },
}));
function mount(admin = false) {
  const store = createStore();
  store.set(adminModeAtom, admin);
  return render(
    <Provider store={store}>
      <SWRConfig value={{ provider: () => new Map() }}>
        <BotManager />
      </SWRConfig>
    </Provider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  mocks.role = "USER";
  mocks.get.mockImplementation(() =>
    Response.json({
      data: {
        bots: [
          {
            id: "b",
            name: "Bot",
            username: "bot",
            managers: [{ id: "a", name: "A" }],
            credentials: [],
          },
        ],
        oidcIssuer: "https://issuer.test",
      },
    }),
  );
});
afterEach(cleanup);

it("offers manager assignment and bot creation only to an elevated server admin", async () => {
  mocks.role = "ADMIN";
  const first = mount();
  await screen.findByText("認証情報を発行");
  expect(screen.queryByText("Botを作成")).toBeNull();
  expect(screen.queryByText("解除")).toBeNull();
  first.unmount();
  mount(true);
  await screen.findByText("Botを作成");
  expect(screen.getByText("解除")).toBeTruthy();
  expect(screen.queryByText("認証情報を発行")).toBeNull();
  expect(screen.queryByText("追加")).toBeNull();
  fireEvent.change(screen.getByLabelText("アカウントを検索"), {
    target: { value: "A" },
  });
  fireEvent.click(screen.getByRole("button", { name: "検索" }));
  expect(screen.getByText("追加済み")).toBeTruthy();
  mocks.assign.mockResolvedValueOnce(new Response());
  fireEvent.click(screen.getByRole("button", { name: /another.*追加/ }));
  await waitFor(() =>
    expect(mocks.assign).toHaveBeenCalledWith(
      { param: { botId: "b", accountId: "another" } },
      { headers: { "X-Account-Id": "", "X-Profile-Id": "" } },
    ),
  );
});

it("lets a manager issue a scoped key and never restores it after dismissal", async () => {
  mocks.issue.mockImplementation(() =>
    Response.json({ data: { apiKey: "temporary-key" } }),
  );
  const first = mount();
  await screen.findByText("認証情報を発行");
  expect(screen.queryByText("Botを作成")).toBeNull();
  expect(screen.queryByText("解除")).toBeNull();
  issueKey();
  await screen.findByText("temporary-key");
  expect(mocks.issue).toHaveBeenCalledWith(
    {
      param: { botId: "b" },
      json: {
        kind: "API_KEY",
        scopes: ["movie:upload"],
        name: "Recorder",
        expiresAt: new Date("2099-01-02T12:00").toISOString(),
      },
    },
    expect.objectContaining({ init: { signal: expect.anything() } }),
  );
  fireEvent.click(screen.getByText("閉じる"));
  await waitFor(() => expect(screen.queryByText("temporary-key")).toBeNull());
  first.unmount();
  mount();
  await screen.findByText("認証情報を発行");
  expect(screen.queryByText("temporary-key")).toBeNull();
});

function issueKey() {
  fireEvent.change(screen.getByLabelText("名前"), {
    target: { value: "Recorder" },
  });
  fireEvent.change(screen.getByLabelText("有効期限（現地時間）"), {
    target: { value: "2099-01-02T12:00" },
  });
  fireEvent.click(screen.getByLabelText("投稿"));
  fireEvent.click(screen.getByText("APIキーを発行"));
}
it("keeps the key dialog open across transient list errors but clears data on loss of access", async () => {
  mocks.issue.mockImplementation(() =>
    Response.json({ data: { apiKey: "temporary-key" } }),
  );
  mount();
  await screen.findByText("認証情報を発行");
  mocks.get.mockImplementationOnce(() => new Response(null, { status: 503 }));
  issueKey();
  await screen.findByText("再試行");
  expect(screen.getByRole("dialog").hasAttribute("open")).toBe(true);
  expect(screen.getByText("temporary-key")).toBeTruthy();
  fireEvent.click(screen.getByText("閉じる"));
  mocks.get.mockImplementationOnce(() => new Response(null, { status: 403 }));
  fireEvent.click(screen.getByText("再試行"));
  await waitFor(() => expect(screen.queryByText("認証情報を発行")).toBeNull());
  expect(screen.queryByText("temporary-key")).toBeNull();
  expect(mocks.issue).toHaveBeenCalledTimes(1);
});

it("releases the modal on an issuance timeout", async () => {
  mocks.issue.mockRejectedValueOnce(
    new DOMException("timeout", "TimeoutError"),
  );
  mount();
  await screen.findByText("認証情報を発行");
  issueKey();
  await screen.findByText(/タイムアウト/);
  expect(screen.queryByRole("dialog")).toBeNull();
});
