// Pure helpers: no DOM, no fetch. Tested in tests/lib.test.js.

/** Validate and fill defaults for the entries of apps.json. Bad entries are dropped with a warning. */
export function normalizeApps(list, warn = () => {}) {
  if (!Array.isArray(list)) throw new Error('apps.json must be an array');
  const seen = new Set();
  const out = [];
  for (const [i, raw] of list.entries()) {
    if (!raw || typeof raw !== 'object' || !raw.name) { warn(`apps.json[${i}] has no name, skipped`); continue; }
    if (raw.repo && !/^[\w.-]+\/[\w.-]+$/.test(raw.repo)) { warn(`apps.json[${i}] repo must look like owner/name`); continue; }
    const id = raw.id || slug(raw.name);
    if (seen.has(id)) { warn(`apps.json[${i}] duplicate id "${id}", skipped`); continue; }
    seen.add(id);
    out.push({
      id,
      name: raw.name,
      description: raw.description || '',
      url: raw.url || '',
      repo: raw.repo || '',
      icon: raw.icon || '',
      color: raw.color || colorFor(id),
      tags: Array.isArray(raw.tags) ? raw.tags : [],
    });
  }
  return out;
}

export function slug(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-');
}

/** A stable pleasant colour for an app without one. */
export function colorFor(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.codePointAt(0)) % 360;
  return `hsl(${h} 45% 42%)`;
}

export function initials(name) {
  const words = String(name).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0]).toUpperCase();
}

/** Map a GitHub Actions run to ok | fail | running | none. */
export function ciState(run) {
  if (!run) return 'none';
  if (run.status !== 'completed') return 'running';
  if (['success', 'skipped', 'neutral'].includes(run.conclusion)) return 'ok';
  return 'fail';
}

/**
 * Turn raw GitHub API responses for one repo into what the dashboard shows.
 * @param {{repo:object, commits?:object[], pulls?:object[], runs?:{workflow_runs:object[]}, release?:object|null}} raw
 */
export function summarize(raw) {
  const { repo, commits = [], pulls = [], runs, release = null } = raw;
  const c = commits[0];
  const run = runs?.workflow_runs?.[0];
  const prs = pulls.length;
  return {
    private: !!repo.private,
    htmlUrl: repo.html_url,
    defaultBranch: repo.default_branch,
    pushedAt: repo.pushed_at,
    stars: repo.stargazers_count || 0,
    prs,
    // open_issues_count counts pull requests too.
    issues: Math.max(0, (repo.open_issues_count || 0) - prs),
    lastCommit: c ? {
      message: (c.commit?.message || '').split('\n')[0],
      date: c.commit?.committer?.date || c.commit?.author?.date,
      author: c.author?.login || c.commit?.author?.name || '',
      url: c.html_url,
      sha: (c.sha || '').slice(0, 7),
    } : null,
    ci: run ? {
      state: ciState(run),
      name: run.name,
      conclusion: run.conclusion,
      date: run.updated_at || run.created_at,
      url: run.html_url,
    } : { state: 'none' },
    release: release ? { tag: release.tag_name, date: release.published_at, url: release.html_url } : null,
  };
}

export function timeAgo(date, now = Date.now()) {
  if (!date) return '';
  const s = Math.round((now - new Date(date).getTime()) / 1000);
  if (s < 45) return 'just now';
  const units = [['y', 31536000], ['mo', 2592000], ['w', 604800], ['d', 86400], ['h', 3600], ['m', 60]];
  for (const [u, n] of units) if (s >= n) return `${Math.floor(s / n)}${u} ago`;
  return `${s}s ago`;
}

/** Order for the dashboard: things needing attention first, then most recently pushed. */
export function attentionScore(sum) {
  if (!sum) return 0;
  return (sum.ci?.state === 'fail' ? 100 : 0) + (sum.ci?.state === 'running' ? 50 : 0) + sum.prs * 2 + sum.issues;
}
