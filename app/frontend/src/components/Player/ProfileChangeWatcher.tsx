import { useAtomValue, useSetAtom } from "jotai";
import { useLayoutEffect, useRef } from "react";
import { StopPlayerAtom } from "@/atoms/Player";
import {
  adminModeAtom,
  selectedAccountIdAtom,
  selectedProfileIdAtom,
} from "@/atoms/SelectedAccount";
import { authClient } from "@/lib/auth-client";

export const ProfileChangeWatcher = () => {
  const { data: authSession } = authClient.useSession();
  const sessionUserId = authSession?.session?.id ?? authSession?.user.id;
  const admin = useAtomValue(adminModeAtom);
  const selectedProfileId = useAtomValue(selectedProfileIdAtom);
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const stopPlayer = useSetAtom(StopPlayerAtom);
  const previousContextRef = useRef({
    admin,
    sessionUserId,
    selectedAccountId,
    selectedProfileId,
  });

  useLayoutEffect(() => {
    if (
      previousContextRef.current.admin === admin &&
      previousContextRef.current.sessionUserId === sessionUserId &&
      previousContextRef.current.selectedAccountId === selectedAccountId &&
      previousContextRef.current.selectedProfileId === selectedProfileId
    )
      return;
    previousContextRef.current = {
      admin,
      sessionUserId,
      selectedAccountId,
      selectedProfileId,
    };
    stopPlayer();
  }, [admin, sessionUserId, selectedAccountId, selectedProfileId, stopPlayer]);

  return null;
};
