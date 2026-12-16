import { io, type Socket } from 'socket.io-client';

// Checks a RUNNING stack from the outside, the way a browser would: SMOKE_BASE_URL defaults to Nginx
const BASE = (process.env.SMOKE_BASE_URL ?? 'http://localhost:8080').replace(/\/+$/, '');
let failures = 0;

async function step<T>(name: string, run: () => Promise<T>): Promise<T | undefined> {
  try {
    const result = await run();
    console.log(`  ✓ ${name}`);
    return result;
  } catch (error) {
    failures += 1;
    console.log(`  ✗ ${name}: ${(error as Error).message}`);
    return undefined;
  }
}

async function call(method: string, path: string, options: { token?: string; body?: unknown } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}

function expectStatus(res: { status: number; body: unknown }, status: number, what: string) {
  if (res.status !== status) throw new Error(`${what}: expected HTTP ${status}, got ${res.status} ${JSON.stringify(res.body)}`);
}

const connect = (token: string) =>
  new Promise<Socket>((resolve, reject) => {
    const socket = io(BASE, { transports: ['websocket'], auth: { token }, reconnection: false });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });

const hear = <T>(socket: Socket, event: string, ms = 8000) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${event}" within ${ms / 1000}s`)), ms);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

(async () => {
  console.log(`Smoke test against ${BASE}`);
  const sockets: Socket[] = [];

  await step('the API answers and its database is connected', async () => {
    const res = await call('GET', '/api/health');
    expectStatus(res, 200, 'health');
    if (res.body.database !== 'connected') throw new Error('the database is not connected');
  });

  await step('the website is served through Nginx', async () => {
    const res = await fetch(`${BASE}/login`);
    if (!res.ok || !(await res.text()).includes('<html')) throw new Error(`GET /login answered ${res.status}`);
  });

  const email = `smoke-${Date.now()}@example.test`;
  const password = 'Password123';
  const admin = await step('a company can sign up', async () => {
    const res = await call('POST', '/api/auth/register-tenant', { body: { companyName: 'Smoke Test Co', email, password } });
    expectStatus(res, 201, 'register');
    return { token: res.body.accessToken as string };
  });

  if (admin) {
    await step('the login cookie is HttpOnly and survives Nginx', async () => {
      const res = await call('POST', '/api/auth/login', { body: { email, password } });
      expectStatus(res, 200, 'login');
      const cookie = res.headers.getSetCookie().find((c) => c.startsWith('refreshToken='));
      if (!cookie?.includes('HttpOnly') || !cookie.includes('Path=/api/auth')) throw new Error(`unexpected cookie: ${cookie}`);
    });

    // keep the AI away from the free model's daily limit
    await step('the AI can be switched off for this company', async () => {
      const res = await call('PUT', '/api/ai/settings', {
        token: admin.token,
        body: { enabled: false, minConfidence: 0.6, minMatchScore: 0.25, maxPassages: 4 },
      });
      expectStatus(res, 200, 'settings');
    });

    const widgetKey = await step('the chat link key is readable', async () => {
      const res = await call('GET', '/api/tenant', { token: admin.token });
      expectStatus(res, 200, 'tenant');
      return res.body.tenant.widgetKey as string;
    });

    const guest = widgetKey
      ? await step('a visitor can get a chat identity', async () => {
          const res = await call('POST', '/api/widget/session', { body: { widgetKey, name: 'Smoke' } });
          expectStatus(res, 201, 'session');
          return { token: res.body.accessToken as string };
        })
      : undefined;

    const agentSocket = await step('the agent connects over WebSocket through Nginx', async () => {
      const socket = await connect(admin.token);
      sockets.push(socket);
      return socket;
    });
    const visitorSocket = guest
      ? await step('the visitor connects over WebSocket through Nginx', async () => {
          const socket = await connect(guest.token);
          sockets.push(socket);
          return socket;
        })
      : undefined;

    if (guest && agentSocket && visitorSocket) {
      const conversationId = await step('a new conversation reaches the agent live', async () => {
        const heard = hear<{ id: string }>(agentSocket, 'conversation:new');
        const res = await call('POST', '/api/conversations', { token: guest.token });
        expectStatus(res, 201, 'start conversation');
        const arrived = await heard;
        if (arrived.id !== res.body.conversation.id) throw new Error('a different conversation arrived');
        return arrived.id;
      });

      if (conversationId) {
        await step('a visitor message reaches the agent live', async () => {
          const join = await visitorSocket.emitWithAck('conversation:join', { conversationId });
          if (!join.ok) throw new Error(`join failed: ${join.error}`);
          const heard = hear<{ content: string }>(agentSocket, 'message:new');
          const ack = await visitorSocket.emitWithAck('message:send', { conversationId, content: 'Hello from the smoke test' });
          if (!ack.ok) throw new Error(`send failed: ${ack.error}`);
          if ((await heard).content !== 'Hello from the smoke test') throw new Error('the wrong message arrived');
        });

        await step('an agent reply reaches the visitor live', async () => {
          const heard = hear<{ content: string }>(visitorSocket, 'message:new');
          const res = await call('POST', `/api/conversations/${conversationId}/messages`, {
            token: admin.token,
            body: { content: 'Hello from the agent' },
          });
          expectStatus(res, 201, 'agent reply');
          if ((await heard).content !== 'Hello from the agent') throw new Error('the wrong message arrived');
        });
      }
    }
  }

  sockets.forEach((socket) => socket.close());
  console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
  process.exit(failures === 0 ? 0 : 1);
})();