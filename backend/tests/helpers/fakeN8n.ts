import http from 'http';
import type { AddressInfo } from 'net';

export type Received = { path: string; token: string | undefined; body: any };

// handler decides the HTTP status for each request (default 200)
export async function startFakeN8n(handler: (received: Received) => number = () => 200) {
  const received: Received[] = [];

  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const entry: Received = {
        path: req.url ?? '',
        token: req.headers['x-supportmind-token'] as string | undefined,
        body: raw ? JSON.parse(raw) : null,
      };
      received.push(entry);
      const status = handler(entry);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: status < 400 }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://localhost:${port}/webhook`,
    received,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}