import type { Server as HttpServer } from "http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { env } from "../config/env";
import { redis } from "../config/redis";
import { authenticateSocket } from "./socket.auth";
import { registerSocketHandlers } from "./socket.handlers";
import { registerBroadcasts } from "./socket.broadcast";

export type SocketServerOptions = {
  // Share live events between several server copies through Redis
  useRedisAdapter?: boolean;
  // Push this process's own app announcements to sockets.
  // Always true in real life; tests switch it off to imitate a second server process.
  listenToAppEvents?: boolean;
};

export function createSocketServer(
  httpServer: HttpServer,
  options: SocketServerOptions = {},
) {
  const { useRedisAdapter = true, listenToAppEvents = true } = options;

  const io = new Server(httpServer, {
    cors: { origin: env.clientUrl, credentials: true },
  });

  const extraConnections: Array<{ disconnect(): void }> = [];

  if (useRedisAdapter) {
    // The adapter needs its own publisher and subscriber connections
    const pub = redis.duplicate();
    const sub = redis.duplicate();
    pub.on("error", (error) =>
      console.error("[redis:pub] error:", error.message),
    );
    sub.on("error", (error) =>
      console.error("[redis:sub] error:", error.message),
    );
    io.adapter(createAdapter(pub, sub));
    extraConnections.push(pub, sub);
  }

  io.use(authenticateSocket);
  io.on("connection", registerSocketHandlers);

  const stopBroadcasting = listenToAppEvents
    ? registerBroadcasts(io)
    : () => undefined;

  async function close() {
    stopBroadcasting();
    // io.close() also closes the HTTP server it is attached to
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
    extraConnections.forEach((connection) => connection.disconnect());
  }

  return { io, close };
}
