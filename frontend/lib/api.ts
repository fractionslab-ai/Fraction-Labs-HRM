const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

// The health endpoint lives at the server root, not under /api/v1.
const HEALTH_URL = `${API_URL.replace(/\/api\/v\d+\/?$/, "")}/health`;

const TOKEN_KEY = "fraction_hrm_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function emit(event: "api:offline" | "api:online") {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(event));
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Lightweight reachability check used by the connection banner. */
export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(HEALTH_URL, { cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

// Retries network errors and transient 5xx so a backend blip/restart doesn't
// surface as a hard "failed to fetch".
const MAX_ATTEMPTS = 3;
const RETRY_STATUSES = new Set([502, 503, 504]);

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let response: Response;
    try {
      response = await fetch(`${API_URL}${path}`, { ...init, headers, cache: "no-store" });
    } catch (error) {
      // Network failure (backend down / restarting). Back off and retry.
      lastError = error;
      if (attempt < MAX_ATTEMPTS) {
        await sleep(attempt * 600);
        continue;
      }
      emit("api:offline");
      throw new ApiError("Can't reach the server. It may be starting up — retrying…", 0);
    }

    if (RETRY_STATUSES.has(response.status) && attempt < MAX_ATTEMPTS) {
      await sleep(attempt * 600);
      continue;
    }

    // Got a real response → we're online.
    emit("api:online");

    // Expired/invalid session → clear token and bounce to login (unless we're
    // already on the login page, e.g. a failed sign-in attempt).
    if (response.status === 401) {
      clearToken();
      if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
        const next = encodeURIComponent(window.location.pathname);
        window.location.href = `/login?next=${next}`;
      }
    }

    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new ApiError(data?.detail || `Request failed (${response.status})`, response.status);
    }

    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }

  emit("api:offline");
  throw new ApiError("Can't reach the server.", 0);
}

/** Fetch a binary file (with auth) as a Blob — used for document download/preview. */
export async function fetchBlob(path: string): Promise<Blob> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_URL}${path}`, { headers, cache: "no-store" });
  if (response.status === 401) clearToken();
  if (!response.ok) {
    throw new ApiError(`Request failed (${response.status})`, response.status);
  }
  return response.blob();
}

export const apiUrl = API_URL;
