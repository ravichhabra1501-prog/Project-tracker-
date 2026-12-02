import { auth } from './firebase.ts';

// Strictly in-memory session token for Login ID + Password sessions (never localStorage/sessionStorage)
let memorySessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  memorySessionToken = token;
}

export function clearSessionToken(): void {
  memorySessionToken = null;
}

export function hasSessionToken(): boolean {
  return memorySessionToken !== null;
}

async function getAuthToken(): Promise<string> {
  if (memorySessionToken) {
    return memorySessionToken;
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Not authenticated. Please sign in.');
  }
  return currentUser.getIdToken();
}

export async function publicApiRequest<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof data === 'object' && data && 'error' in data
        ? String((data as any).error)
        : `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return data as T;
}

export async function apiRequest<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getAuthToken();
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof data === 'object' && data && 'error' in data
        ? String((data as any).error)
        : `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return data as T;
}

export async function downloadProtectedFile(
  documentId: number,
  filename: string
): Promise<void> {
  const token = await getAuthToken();
  const response = await fetch(`/api/documents/${documentId}/download`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    let errorMsg = `Download failed (${response.status})`;
    try {
      const json = await response.json();
      if (json?.error) errorMsg = json.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(errorMsg);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
