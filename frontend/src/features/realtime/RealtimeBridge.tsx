"use client";

import { useEffect } from "react";
import { closeSocket, getSocket } from "@/lib/socket";
import { useAppDispatch, useAppStore } from "@/store/hooks";
import { registerStaffRealtime } from "./staffRealtime";

// Renders nothing. While it is on screen, the live connection is open.
export function RealtimeBridge() {
  const dispatch = useAppDispatch();
  const store = useAppStore();

  useEffect(() => {
    const socket = getSocket();
    const stop = registerStaffRealtime(
      socket,
      dispatch,
      () => store.getState().conversations.selectedId,
    );
    socket.connect();
    return () => {
      stop();
      closeSocket();
    };
  }, [dispatch, store]);

  return null;
}
