import { useAtomValue } from "jotai";
import useSWR from "swr";
import {
  selectedAccountIdAtom,
  selectedProfileIdAtom,
} from "@/atoms/SelectedAccount";
import { DashboardPageSize } from "@/constants/pagination";
import { authClient } from "@/lib/auth-client";
import { client } from "@/lib/client";

export const useMyMovies = (page = 1, limit = DashboardPageSize) => {
  const { data: authSession } = authClient.useSession();
  const session = authSession?.user.id;
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const selectedProfileId = useAtomValue(selectedProfileIdAtom);

  return useSWR(
    session
      ? ["movies", page, limit, selectedAccountId, selectedProfileId, session]
      : null,
    async ([_, p, l, account, profileId]) => {
      const res = await client.api.v4.movies.$get(
        {
          query: {
            page: p.toString(),
            limit: l.toString(),
            author: profileId || undefined,
            mine: "true",
          },
        },
        {
          headers: {
            "X-Profile-Id": profileId ?? "",
            "X-Account-Id": account ?? "",
          },
        },
      );
      if (!res.ok) throw new Error("Failed to fetch");
      const json = await res.json();
      return json.data;
    },
    {
      revalidateOnFocus: false,
    },
  );
};

export const useMySeries = (page = 1, limit = DashboardPageSize) => {
  const { data: authSession } = authClient.useSession();
  const session = authSession?.user.id;
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const selectedProfileId = useAtomValue(selectedProfileIdAtom);

  return useSWR(
    session
      ? ["series", page, limit, selectedAccountId, selectedProfileId, session]
      : null,
    async ([_, p, l, account, profileId]) => {
      const res = await client.api.v4.series.$get(
        {
          query: {
            page: p.toString(),
            limit: l.toString(),
            author: profileId || undefined,
            mine: "true",
          },
        },
        {
          headers: {
            "X-Profile-Id": profileId ?? "",
            "X-Account-Id": account ?? "",
          },
        },
      );
      if (!res.ok) throw new Error("Failed to fetch");
      const json = await res.json();
      return json.data;
    },
    {
      revalidateOnFocus: false,
    },
  );
};

export const useMyPlaylists = (page = 1, limit = DashboardPageSize) => {
  const { data: authSession } = authClient.useSession();
  const session = authSession?.user.id;
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const selectedProfileId = useAtomValue(selectedProfileIdAtom);

  return useSWR(
    session
      ? [
          "playlists",
          page,
          limit,
          selectedAccountId,
          selectedProfileId,
          session,
        ]
      : null,
    async ([_, p, l, account, profileId]) => {
      const res = await client.api.v4.playlists.$get(
        {
          query: {
            page: p.toString(),
            limit: l.toString(),
            author: profileId || undefined,
            mine: "true",
          },
        },
        {
          headers: {
            "X-Profile-Id": profileId ?? "",
            "X-Account-Id": account ?? "",
          },
        },
      );
      if (!res.ok) throw new Error("Failed to fetch");
      const json = await res.json();
      return json.data;
    },
    {
      revalidateOnFocus: false,
    },
  );
};

// Directory operations are independent of the profile currently being managed.
export const systemRequest = {
  headers: { "X-Profile-Id": "", "X-Account-Id": "" },
};

export function useAccounts(query: string | null, page: number) {
  return useSWR(
    query === null ? null : (["admin-accounts", query, page] as const),
    async ([, q, currentPage]) => {
      const response = await client.api.v4.accounts.$get(
        {
          query: {
            q,
            page: String(currentPage),
            limit: String(DashboardPageSize),
          },
        },
        systemRequest,
      );
      if ([401, 403].includes(response.status)) return null;
      if (!response.ok) throw new Error("アカウント一覧を取得できませんでした");
      return (await response.json()).data;
    },
  );
}

export function useAccountDetail(accountId: string) {
  return useSWR(["admin-account", accountId] as const, async ([, id]) => {
    const response = await client.api.v4.accounts[":id"].$get(
      { param: { id } },
      systemRequest,
    );
    if ([401, 403, 404].includes(response.status)) return null;
    if (!response.ok) throw new Error("アカウントを取得できませんでした");
    const { data } = await response.json();
    // /accounts/me is reserved for identity lookup, not a directory record.
    return data.id === id && Array.isArray(data.profiles) ? data : null;
  });
}
