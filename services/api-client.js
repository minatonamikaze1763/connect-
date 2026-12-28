const base = "https://server.nextdimensioncustoms.in/api/connect/v1";
const key = "ndc-connect-session";

export function session(token) {
  if (token === null) sessionStorage.removeItem(key);
  if (token) sessionStorage.setItem(key, token);
  return sessionStorage.getItem(key);
}

export async function api(path, { method = "GET", data, timeoutMs = 10000 } = {}) {
  const headers = new Headers({ Accept: "application/json" });
  const token = session();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (data !== undefined) headers.set("Content-Type", "application/json");
  let response;
  try {
    response = await fetch(base + path, {
      method, headers, credentials: "omit", signal: AbortSignal.timeout(timeoutMs),
      body: data === undefined ? undefined : JSON.stringify(data)
    });
  } catch {
    throw new Error("Connect could not reach the server. Try again later.");
  }
  const result = await response.json().catch(() => null);
  if (response.status === 401 && path !== "/auth/login") {
    session(null);
    location.assign("/auth/login.html");
  }
  if (!response.ok || !result?.success) {
    throw new Error(result?.error?.message || "Connect is temporarily unavailable.");
  }
  return result.data;
}
