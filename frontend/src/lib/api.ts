import { API_URL } from "./config";
import { getAccessToken, setAccessToken } from "./tokenStore";
import type { AuthResponse } from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  auth?: boolean; // send the access token (default true)
  retryOn401?: boolean; // on 401, try to refresh the session once (guests have nothing to refresh)
};

let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

async function readBody(res: Response): Promise<any> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// The backend sends { message } or { message, errors: [{ field, message }] }
function errorMessage(data: any): string {
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors.map((e: { message: string }) => e.message).join(". ");
  }
  return data?.message ?? "Request failed";
}

// One refresh at a time. Refresh tokens rotate, so two simultaneous
// refreshes would look like theft and end every session.
let refreshing: Promise<AuthResponse> | null = null;

export function refreshSession(): Promise<AuthResponse> {
  if (!refreshing) {
    refreshing = (async () => {
      const res = await fetch(`${API_URL}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      const data = await readBody(res);
      if (!res.ok) throw new ApiError(res.status, errorMessage(data));
      setAccessToken(data.accessToken);
      return data as AuthResponse;
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

export async function apiFetch<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { method = "GET", body, auth = true, retryOn401 = true } = options;

  const isForm = typeof FormData !== "undefined" && body instanceof FormData;

  const send = () => {
    const headers: Record<string, string> = {};
    // A FormData body (a file upload) must NOT get a JSON content type: the browser adds its own
    if (body !== undefined && !isForm)
      headers["Content-Type"] = "application/json";
    const token = getAccessToken();
    if (auth && token) headers.Authorization = `Bearer ${token}`;

    return fetch(`${API_URL}${path}`, {
      method,
      headers,
      credentials: "include",
      body:
        body === undefined
          ? undefined
          : isForm
            ? (body as FormData)
            : JSON.stringify(body),
    });
  };

  let res = await send();

  if (res.status === 401 && auth && retryOn401) {
    let refreshed = false;
    try {
      await refreshSession();
      refreshed = true;
    } catch {
      // the session really is over; handled below
    }
    if (refreshed) res = await send();
    if (res.status === 401) unauthorizedHandler?.();
  }

  const data = await readBody(res);
  if (!res.ok) throw new ApiError(res.status, errorMessage(data));
  return data as T;
}
