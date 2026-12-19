// Same origin in both modes: the built bundle is served by the API, and in dev
// Vite proxies /api to it (see vite.config.ts), so the API port lives in one place.
const API = "";

/** Absolute URL for endpoints that stream files instead of JSON (backup export). */
export function apiUrl(path: string): string {
  return `${API}${path}`;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body as T;
}
