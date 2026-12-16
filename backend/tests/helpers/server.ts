import http from "http";
import type { AddressInfo } from "net";
import app from "../../src/app";
import {
  createSocketServer,
  type SocketServerOptions,
} from "../../src/realtime/socket.server";

// Starts the real app (REST + Socket.io) on a free port
export async function startServer(options: SocketServerOptions = {}) {
  const httpServer = http.createServer(app);
  const sockets = createSocketServer(httpServer, options);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, () => resolve());
  });
  const { port } = httpServer.address() as AddressInfo;

  return {
    baseUrl: `http://localhost:${port}`,
    close: () => sockets.close(),
  };
}
