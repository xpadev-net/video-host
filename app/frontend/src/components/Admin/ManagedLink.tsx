import { useAtomValue } from "jotai";
import {
  selectedAccountIdAtom,
  selectedProfileIdAtom,
} from "@/atoms/SelectedAccount";

// Shared editors must stay in their originating workspace through save, cancel,
// upload completion and error recovery, including links opened in a new tab.
export function useManagementLinks(section: "videos" | "series" | "playlists") {
  const accountId = useAtomValue(selectedAccountIdAtom);
  const profile = useAtomValue(selectedProfileIdAtom);
  if (accountId && profile) {
    const context = { params: { accountId }, search: { profile } };
    return {
      list: { to: `/admin/accounts/$accountId/manage/${section}`, ...context },
      create: {
        to: `/admin/accounts/$accountId/manage/${section}/new`,
        ...context,
      },
      edit: (id: string) =>
        ({
          to: `/admin/accounts/$accountId/manage/${section}/$id/edit`,
          params: { accountId, id },
          search: { profile },
        }) as const,
    } as const;
  }
  return {
    list: { to: `/dashboard/${section}` },
    create: { to: `/dashboard/${section}/new` },
    edit: (id: string) =>
      ({ to: `/dashboard/${section}/$id/edit`, params: { id } }) as const,
  } as const;
}
