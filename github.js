// GitHub REST access from the browser. The token never leaves this device except to api.github.com.
import { summarize } from './lib.js';

const API = 'https://api.github.com';
const TOKEN_KEY = 'lama-hub:token';
const CACHE_KEY = 'lama-hub:gh-cache';
export const CACHE_MS = 10 * 60 * 1000;

export const token = {
  get: () => localStorage.getItem(TOKEN_KEY) || '',
  set: (t) => t ? localStorage.setItem(TOKEN_KEY, t.trim()) : localStorage.removeItem(TOKEN_KEY),
};

export class GitHubError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function get(path) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const t = token.get();
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(API + path, { headers, cache: 'no-store' });
  if (res.ok) return res.json();
  if (res.status === 404) return null;
  if (res.status === 401) throw new GitHubError('Token rejected: check it in Settings', 401);
  if (res.status === 403 || res.status === 429) {
    const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
    const when = reset ? ` until ${new Date(reset).toLocaleTimeString()}` : '';
    throw new GitHubError(t ? `Rate limited${when}` : `Rate limited${when}. Add a token in Settings for more.`, res.status);
  }
  throw new GitHubError(`GitHub answered ${res.status}`, res.status);
}

/** Fetch everything the dashboard shows for one "owner/name". Returns null when the repo can't be seen. */
export async function fetchRepo(fullName) {
  const repo = await get(`/repos/${fullName}`);
  if (!repo) return null;
  const [commits, pulls, runs, release] = await Promise.all([
    get(`/repos/${fullName}/commits?per_page=1`).catch(() => []),
    get(`/repos/${fullName}/pulls?state=open&per_page=100`).catch(() => []),
    get(`/repos/${fullName}/actions/runs?per_page=1`).catch(() => null),
    get(`/repos/${fullName}/releases/latest`).catch(() => null),
  ]);
  return summarize({ repo, commits: commits || [], pulls: pulls || [], runs, release });
}

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; }
}

export function cached(fullName) {
  return readCache()[fullName] || null;
}

/** Cached fetch: { data, at, error }. force skips the freshness check. */
export async function repoStatus(fullName, { force = false } = {}) {
  const hit = cached(fullName);
  if (!force && hit && Date.now() - hit.at < CACHE_MS) return hit;
  try {
    const entry = { data: await fetchRepo(fullName), at: Date.now() };
    const all = readCache();
    all[fullName] = entry;
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
    return entry;
  } catch (e) {
    // Keep showing the last good data alongside the error.
    return { ...(hit || { data: null, at: 0 }), error: e.message };
  }
}

export function clearCache() { localStorage.removeItem(CACHE_KEY); }

/** Who the token belongs to, plus remaining rate limit. */
export async function whoAmI() {
  const [user, rate] = await Promise.all([get('/user'), get('/rate_limit')]);
  return { login: user?.login, remaining: rate?.resources?.core?.remaining, limit: rate?.resources?.core?.limit };
}

/** Is the app's live URL answering? Same-origin apps give a real status; others are best-effort. */
export async function ping(url) {
  try {
    const sameOrigin = new URL(url, location.href).origin === location.origin;
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store', mode: sameOrigin ? 'same-origin' : 'no-cors' });
    return sameOrigin ? (res.ok ? 'up' : 'down') : 'unknown';
  } catch {
    return 'down';
  }
}
