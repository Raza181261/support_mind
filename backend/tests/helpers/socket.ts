import { io, type Socket } from "socket.io-client";

const openSockets: Socket[] = [];

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export function connectSocket(
  baseUrl: string,
  token?: string,
): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(baseUrl, {
      auth: token ? { token } : {},
      transports: ["websocket"],
      reconnection: false,
      forceNew: true,
    });
    openSockets.push(socket);
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", (error) => reject(error));
  });
}

export function closeAllSockets() {
  for (const socket of openSockets.splice(0)) {
    socket.close();
  }
}

export type Ack<T = unknown> = { ok: boolean; data?: T; error?: string };

// Sends an event and waits for the server's { ok, data | error } answer
export function emitWithAck<T = unknown>(
  socket: Socket,
  event: string,
  payload?: unknown,
): Promise<Ack<T>> {
  return socket.timeout(3000).emitWithAck(event, payload);
}

// Resolves with the data of the next event, or fails after a timeout
export function waitForEvent<T = any>(
  socket: Socket,
  event: string,
  timeoutMs = 3000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for "${event}"`));
    }, timeoutMs);
    const handler = (data: T) => {
      clearTimeout(timer);
      resolve(data);
    };
    socket.once(event, handler);
  });
}

// Records everything heard on these events, so a test can check "nothing arrived"
export function listen(socket: Socket, eventNames: string[]) {
  const heard: Array<{ event: string; data: unknown }> = [];
  for (const event of eventNames) {
    socket.on(event, (data) => heard.push({ event, data }));
  }
  return heard;
}
