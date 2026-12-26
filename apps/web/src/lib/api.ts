import { createClient } from "@supabase/supabase-js";
export const supabase =
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
    ? createClient(
        import.meta.env.VITE_SUPABASE_URL,
        import.meta.env.VITE_SUPABASE_ANON_KEY,
        {
          auth: {
            flowType: "pkce",
            persistSession: true,
            detectSessionInUrl: true,
            autoRefreshToken: true,
          },
        },
      )
    : null;
export const API = (import.meta.env.VITE_API_URL || "") + "/api/v1";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message);
  }
}
export async function authHeaders() {
  const session = supabase
    ? (await supabase.auth.getSession()).data.session
    : null;
  return session
    ? { Authorization: `Bearer ${session.access_token}` }
    : { Authorization: "" };
}
export async function request(path: string, options: RequestInit = {}) {
  const headers = await authHeaders();
  return fetch(`${API}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...headers,
      ...(!(options.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...options.headers,
    },
  });
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await request(path, options);
  const json = await response.json().catch(() => ({
    error: { message: "The server returned an unexpected response." },
  }));
  if (!response.ok)
    throw new ApiError(
      json.error?.message || "Unable to complete this request.",
      response.status,
      json.error?.code || "REQUEST_FAILED",
    );
  return json.data as T;
}
export const post = <T>(
  path: string,
  body: unknown = {},
  headers?: Record<string, string>,
) => api<T>(path, { method: "POST", body: JSON.stringify(body), headers });
export const patch = <T>(path: string, body: unknown) =>
  api<T>(path, { method: "PATCH", body: JSON.stringify(body) });
export async function download(path: string, name: string) {
  const response = await request(path);
  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error?.message || "Download failed.");
  }
  if (response.headers.get("content-type")?.includes("application/json")) {
    const data = await response.json();
    if (data.data?.url) {
      window.open(data.data.url, "_blank", "noopener,noreferrer");
      return;
    }
  }
  const url = URL.createObjectURL(await response.blob()),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
