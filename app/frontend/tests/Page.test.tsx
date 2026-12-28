import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "../src/components/ui/button";
import { PageHeader, PageState } from "../src/components/ui/page";

describe("Page headings and states", () => {
  afterEach(cleanup);

  it("keeps the page title above the embedded empty state", () => {
    render(
      <>
        <PageHeader title="視聴履歴" />
        <PageState title="視聴履歴はありません" />
      </>,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "視聴履歴",
    );
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "視聴履歴はありません",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("exposes a standalone heading and a home link with a decorative icon", () => {
    render(
      <PageState
        standalone
        icon={<span>404</span>}
        title="ページが見つかりません"
        action={
          <Button asChild>
            <a href="/">ホームへ戻る</a>
          </Button>
        }
      />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "ページが見つかりません",
    );
    expect(
      screen.getByText("404").closest('[aria-hidden="true"]'),
    ).not.toBeNull();
    expect(
      screen.getByRole("link", { name: "ホームへ戻る" }).getAttribute("href"),
    ).toBe("/");
  });

  it("announces failures and keeps the retry action usable", () => {
    const retry = vi.fn();
    render(
      <PageState
        alert
        title="読み込めませんでした"
        action={
          <Button type="button" onClick={retry}>
            再試行
          </Button>
        }
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "読み込めませんでした",
    );
    fireEvent.click(screen.getByRole("button", { name: "再試行" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
