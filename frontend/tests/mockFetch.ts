import { vi } from "vitest";

type FakeRequest = { url: string; body: any; headers: Record<string, string> };
type Reply = { status?: number; body?: unknown };
type Route = Reply | ((request: FakeRequest) => Reply);

// Replaces fetch. Routes look like "POST /api/auth/login". Any request without a route
// throws, so a test can never talk to the real network by accident.
export function mockFetch(routes: Record<string, Route>) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const key = `${(init?.method ?? "GET").toUpperCase()} ${url.pathname}`;
      const route = routes[key];
      if (!route) throw new Error(`Unexpected request: ${key}`);

      const request: FakeRequest = {
        url: url.toString(),
        // body: init?.body ? JSON.parse(String(init.body)) : undefined,

        body:
          typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
        headers: (init?.headers ?? {}) as Record<string, string>,
      };
      const reply = typeof route === "function" ? route(request) : route;
      const status = reply.status ?? 200;
      const text = reply.body === undefined ? "" : JSON.stringify(reply.body);

      return {
        ok: status >= 200 && status < 300,
        status,
        text: async () => text,
      } as Response;
    },
  );

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
