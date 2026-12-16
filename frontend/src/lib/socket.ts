import { io, type Socket } from "socket.io-client";
import { API_URL } from "./config";
import { getAccessToken } from "./tokenStore";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(API_URL || undefined, {
      autoConnect: false,
      transports: ["websocket"],
      // A function, so every (re)connection uses the CURRENT token
      auth: (callback) => callback({ token: getAccessToken() }),
    });
  }
  return socket;
}

export function closeSocket() {
  socket?.disconnect();
  socket = null;
}

// Join a conversation room. If we are not connected yet, the "connect" handler joins later.
export function joinConversation(conversationId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const current = getSocket();
    if (!current.connected) {
      const timer = setTimeout(() => {
        current.off("connect", onConnect);
        reject(new Error("Could not connect to the chat server"));
      }, 5000);
      const onConnect = () => {
        clearTimeout(timer);
        current.off("connect", onConnect);
        join();
      };
      current.once("connect", onConnect);
      return;
    }

    join();

    function join() {
      current
        .timeout(3000)
        .emit(
          "conversation:join",
          { conversationId },
          (error: Error | null, response?: { ok: boolean; error?: string }) => {
            if (error) return reject(error);
            if (!response?.ok)
              return reject(new Error(response?.error ?? "Could not join"));
            resolve();
          },
        );
    }
  });
}

export function emitTyping(conversationId: string, isTyping: boolean) {
  const current = getSocket();
  if (current.connected) current.emit("typing", { conversationId, isTyping });
}
