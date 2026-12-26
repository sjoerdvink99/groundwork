export const BASE = "/api/v1";

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (body && typeof body.detail === "string") return body.detail;
  } catch {}
  return `${res.status} ${res.statusText}`;
}

export async function fetchOk(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(await errorMessage(res));
  return res;
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetchOk(url, init);
  return res.json() as Promise<T>;
}

export async function fetchDelete(url: string): Promise<void> {
  await fetchOk(url, { method: "DELETE" });
}
