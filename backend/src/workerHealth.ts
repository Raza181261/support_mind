import http from 'http';

// A worker has no web port of its own, so Kubernetes could not ask "are you alive?".
// This tiny server answers that, on a port only the cluster looks at.
export function startHealthServer(options: { port: number; ready: () => Promise<void> }) {
  const server = http.createServer(async (req, res) => {
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    if (req.url === '/live') return send(200, { status: 'ok' }); // the process runs
    if (req.url === '/ready') {
      try {
        await options.ready(); // it can reach what it needs
        return send(200, { status: 'ok' });
      } catch {
        return send(503, { status: 'unavailable' }); // no details: this port is not private enough for them
      }
    }
    return send(404, { error: 'not_found' });
  });
  server.listen(options.port);

  return {
    server,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}