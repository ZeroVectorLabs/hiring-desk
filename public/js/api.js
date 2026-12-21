// Fetch wrapper: same-origin only, sends the CSRF token on every change.
export const state = { session: null };

export async function api(path, { method = 'GET', body, raw } = {}) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-CSRF-Token'] = state.session?.csrf || '';
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const res = await fetch('/api' + path, {
    method, headers, credentials: 'same-origin',
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') { location.hash = '#/login'; throw new Error(data.error || 'Please sign in'); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

export async function loadSession() {
  state.session = await api('/session');
  return state.session;
}
