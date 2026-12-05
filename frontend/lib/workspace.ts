"use client";

/**
 * Current workspace for the teacher app: "personal" or an institution id.
 * Sent to the backend as `X-Workspace` on every API request (axios and fetch).
 */
export const WS_KEY = "workspace";
export const WS_CHANGED = "synexis:workspace-changed";

// Teachers default to Personal; students default to "all" (every class they're in)
const defaultWorkspace = () => {
  try { return JSON.parse(localStorage.getItem("user") || "{}")?.role === "student" ? "all" : "personal"; } catch { return "personal"; }
};

export const getWorkspace = () => {
  if (typeof window === "undefined") return "personal";
  try { return localStorage.getItem(WS_KEY) || defaultWorkspace(); } catch { return "personal"; }
};

/** Switch workspace and reload the app so every page refetches in the new scope. */
export function switchWorkspace(id: string, to = "/teacher") {
  try { localStorage.setItem(WS_KEY, id || defaultWorkspace()); } catch {}
  window.dispatchEvent(new Event(WS_CHANGED));
  window.location.assign(to);
}

// Add the header to fetch() calls that go to our API (many pages use fetch directly)
declare global { interface Window { __wsFetchPatched?: boolean } }
if (typeof window !== "undefined" && !window.__wsFetchPatched) {
  window.__wsFetchPatched = true;
  const api = process.env.NEXT_PUBLIC_API_URL || "";
  const orig = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (api && url.startsWith(api)) {
      const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
      if (!headers.has("X-Workspace")) headers.set("X-Workspace", getWorkspace());
      return orig(input, { ...init, headers });
    }
    return orig(input, init);
  };
}
