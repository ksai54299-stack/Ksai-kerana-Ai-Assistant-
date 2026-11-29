import { auth } from './firebase';

// In-memory token store (never written to localStorage or sessionStorage)
let inMemorySessionToken: string | null = null;

export function setInMemoryToken(token: string | null) {
  inMemorySessionToken = token;
}

export function getInMemoryToken(): string | null {
  return inMemorySessionToken;
}

export async function getActiveAuthHeader(): Promise<string | null> {
  if (inMemorySessionToken) {
    return `Bearer ${inMemorySessionToken}`;
  }
  const currentUser = auth.currentUser;
  if (currentUser) {
    const idToken = await currentUser.getIdToken();
    return `Bearer ${idToken}`;
  }
  return null;
}

export async function apiRequest<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const authHeader = await getActiveAuthHeader();
  if (authHeader) {
    headers.set('Authorization', authHeader);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const text = await response.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }

  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }
  return data as T;
}
