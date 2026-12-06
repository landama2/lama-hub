import { normalizeApps, initials, timeAgo, attentionScore } from './lib.js';
import { token, repoStatus, cached, clearCache, whoAmI, ping } from './github.js';

const $ = (sel) => document.querySelector(sel);
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const OPEN_KEY = 'lama-hub:open-mode';
const prefs = {
  get openMode() { return localStorage.getItem(OPEN_KEY) || 'embed'; },
  set openMode(v) { localStorage.setItem(OPEN_KEY, v); },
};

let apps = [];
const status = new Map(); // repo -> { data, at, error, loading }
const live = new Map(); // app id -> up | down | unknown

// ---------- data ----------

async function loadApps() {
  const res = await fetch('apps.json', { cache: 'no-cache' });
  apps = normalizeApps(await res.json(), (w) => console.warn(w));
}

function statusOf(app) {
  return app.repo ? status.get(app.repo) || cached(app.repo) : null;
}

async function refresh({ force = false } = {}) {
  const jobs = apps.filter((a) => a.repo).map(async (a) => {
    status.set(a.repo, { ...(statusOf(a) || {}), loading: true });
    rerenderIf('dev', 'app');
    status.set(a.repo, await repoStatus(a.repo, { force }));
    rerenderIf('dev', 'app');
  });
  const pings = apps.filter((a) => a.url).map(async (a) => {
    live.set(a.id, await ping(a.url));
    rerenderIf('dev', 'app');
  });
  await Promise.all([...jobs, ...pings]);
}

// ---------- pieces ----------

function iconHtml(app, size = 'md') {
  const fallback = `<span class="icon-fallback" style="background:${esc(app.color)}">${esc(initials(app.name))}</span>`;
  if (!app.icon) return `<span class="icon ${size}">${fallback}</span>`;
  return `<span class="icon ${size}" style="background:${esc(app.color)}"><img src="${esc(app.icon)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'icon-fallback',textContent:${esc(JSON.stringify(initials(app.name)))}}))"></span>`;
}

const CI_LABEL = { ok: 'Passing', fail: 'Failing', running: 'Running', none: 'No CI' };

function badges(app) {
  const s = statusOf(app);
  const d = s?.data;
  const out = [];
  if (d) {
    out.push(`<a class="badge ci-${d.ci.state}" href="${esc(d.ci.url || d.htmlUrl + '/actions')}" target="_blank" rel="noopener" title="${esc(d.ci.name || '')}">${CI_LABEL[d.ci.state]}</a>`);
    out.push(`<a class="badge" href="${esc(d.htmlUrl)}/issues" target="_blank" rel="noopener">${d.issues} issue${d.issues === 1 ? '' : 's'}</a>`);
    out.push(`<a class="badge${d.prs ? ' hot' : ''}" href="${esc(d.htmlUrl)}/pulls" target="_blank" rel="noopener">${d.prs} PR${d.prs === 1 ? '' : 's'}</a>`);
    if (d.release) out.push(`<a class="badge" href="${esc(d.release.url)}" target="_blank" rel="noopener">${esc(d.release.tag)}</a>`);
    if (d.private) out.push('<span class="badge">private</span>');
  }
  const l = live.get(app.id);
  if (l === 'up') out.push('<span class="badge ci-ok">Site up</span>');
  if (l === 'down') out.push('<span class="badge ci-fail">Site down</span>');
  return out.join('');
}

function repoLine(app) {
  if (!app.repo) return '<p class="dim">No repository linked.</p>';
  const s = statusOf(app);
  if (!s) return '<p class="dim">Loading…</p>';
  if (s.error && !s.data) return `<p class="err">${esc(s.error)}</p>`;
  if (!s.data) {
    return `<p class="dim">Can't see <code>${esc(app.repo)}</code>. ${token.get() ? 'Check that your token covers it.' : 'If it is private, <a href="#/settings">add a token</a>.'}</p>`;
  }
  const c = s.data.lastCommit;
  return `
    ${c ? `<p class="commit"><a href="${esc(c.url)}" target="_blank" rel="noopener"><code>${esc(c.sha)}</code> ${esc(c.message)}</a> <span class="dim">· ${esc(timeAgo(c.date))}</span></p>` : '<p class="dim">No commits.</p>'}
    ${s.error ? `<p class="err small">${esc(s.error)} (showing data from ${esc(timeAgo(s.at))})</p>` : ''}`;
}

// ---------- views ----------

function viewApps() {
  if (!apps.length) return `<section class="empty"><p>No apps yet. Add them to <code>apps.json</code>.</p></section>`;
  return `
    <section class="grid">
      ${apps.map((a) => `
        <a class="tile" href="#/run/${esc(a.id)}" data-open="${esc(a.id)}">
          ${iconHtml(a, 'lg')}
          <span class="tile-name">${esc(a.name)}</span>
        </a>`).join('')}
    </section>
    <p class="hint dim">Tap to open. Details and repo status are under <a href="#/dev">Dev</a>.</p>`;
}

function viewDev() {
  const sorted = [...apps].sort((a, b) => {
    const sa = statusOf(a)?.data, sb = statusOf(b)?.data;
    return attentionScore(sb) - attentionScore(sa) || new Date(sb?.pushedAt || 0) - new Date(sa?.pushedAt || 0);
  });
  const ats = apps.map((a) => statusOf(a)?.at).filter(Boolean);
  const oldest = ats.length ? Math.min(...ats) : 0;
  return `
    <div class="toolbar">
      <span class="dim small">${oldest ? `Updated ${esc(timeAgo(oldest))}` : ''}${token.get() ? '' : ' · No token: public repos only'}</span>
      <button id="refresh">Refresh</button>
    </div>
    <section class="cards">
      ${sorted.map((a) => `
        <article class="card">
          <header>
            <a href="#/app/${esc(a.id)}" class="card-title">${iconHtml(a, 'sm')}<span>${esc(a.name)}</span></a>
            ${statusOf(a)?.loading ? '<span class="spinner" aria-label="loading"></span>' : ''}
          </header>
          <div class="badges">${badges(a)}</div>
          ${repoLine(a)}
        </article>`).join('')}
    </section>`;
}

function viewApp(id) {
  const a = apps.find((x) => x.id === id);
  if (!a) return '<p>Unknown app. <a href="#/">Back</a></p>';
  const gh = a.repo ? `https://github.com/${a.repo}` : '';
  const d = statusOf(a)?.data;
  return `
    <section class="detail">
      <div class="detail-head">${iconHtml(a, 'lg')}<div><h2>${esc(a.name)}</h2><p class="dim">${esc(a.description)}</p></div></div>
      <div class="actions">
        ${a.url ? `<a class="btn primary" href="#/run/${esc(a.id)}" data-open="${esc(a.id)}">Open</a>` : ''}
        ${a.url ? `<a class="btn" href="${esc(a.url)}" target="_blank" rel="noopener">Open in new tab</a>` : ''}
        ${gh ? `<a class="btn" href="${gh}" target="_blank" rel="noopener">Repository</a>` : ''}
        ${gh ? `<a class="btn" href="${gh}/issues/new" target="_blank" rel="noopener">New issue</a>` : ''}
        ${gh ? `<a class="btn" href="${gh}/actions" target="_blank" rel="noopener">Actions</a>` : ''}
      </div>
      <div class="badges">${badges(a)}</div>
      ${repoLine(a)}
      ${d ? `<dl class="facts">
        <dt>Branch</dt><dd>${esc(d.defaultBranch)}</dd>
        <dt>Last push</dt><dd>${esc(timeAgo(d.pushedAt))}</dd>
        ${d.ci.state !== 'none' ? `<dt>Last workflow</dt><dd>${esc(d.ci.name)} · ${esc(d.ci.conclusion || 'in progress')} · ${esc(timeAgo(d.ci.date))}</dd>` : ''}
      </dl>` : ''}
      ${a.tags.length ? `<p class="tags">${a.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</p>` : ''}
    </section>`;
}

function viewSettings() {
  const t = token.get();
  return `
    <section class="settings">
      <h2>GitHub token</h2>
      <p class="dim small">Needed for private repos and a higher rate limit. It is stored only in this browser and sent only to api.github.com.</p>
      <form id="token-form" class="row">
        <input id="token" type="password" autocomplete="off" placeholder="github_pat_…" value="${esc(t)}">
        <button type="submit">Save</button>
        ${t ? '<button type="button" id="token-clear" class="ghost">Remove</button>' : ''}
      </form>
      <p id="token-status" class="small"></p>
      <details class="small">
        <summary>How to create one</summary>
        <ol>
          <li>Open GitHub → Settings → Developer settings → <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Fine-grained tokens → Generate new token</a>.</li>
          <li>Repository access: <b>All repositories</b>, or pick the ones in the hub.</li>
          <li>Repository permissions, all <b>Read-only</b>: Actions, Contents, Issues, Metadata, Pull requests.</li>
          <li>Set an expiry, generate it, and paste it here on each device you use.</li>
        </ol>
      </details>

      <h2>Opening apps</h2>
      <div class="row">
        <label><input type="radio" name="open" value="embed" ${prefs.openMode === 'embed' ? 'checked' : ''}> Inside the hub</label>
        <label><input type="radio" name="open" value="direct" ${prefs.openMode === 'direct' ? 'checked' : ''}> Go to the app</label>
      </div>
      <p class="dim small">Inside the hub keeps a bar on top to come back. Going to the app gives it the whole screen.</p>

      <h2>Data</h2>
      <div class="row"><button id="clear-cache" class="ghost">Clear cached repo data</button></div>
      <p class="dim small">The app list comes from <code>apps.json</code> in the lama-hub repo.</p>
    </section>`;
}

function viewRun(id) {
  const a = apps.find((x) => x.id === id);
  if (!a?.url) return '<p>Unknown app. <a href="#/">Back</a></p>';
  return `
    <div class="runbar">
      <a href="#/" class="runbar-btn" aria-label="Back to hub">‹ Hub</a>
      <span class="runbar-title">${iconHtml(a, 'xs')} ${esc(a.name)}</span>
      <button class="runbar-btn" id="run-reload" aria-label="Reload">⟳</button>
      <a class="runbar-btn" href="${esc(a.url)}" aria-label="Open the app full screen">↗</a>
    </div>
    <iframe class="run" src="${esc(a.url)}" title="${esc(a.name)}"
      allow="camera; microphone; clipboard-read; clipboard-write; fullscreen; web-share; geolocation; screen-wake-lock"></iframe>`;
}

// ---------- router ----------

const routes = {
  '': ['apps', () => viewApps()],
  dev: ['dev', () => viewDev()],
  settings: ['settings', () => viewSettings()],
  app: ['app', (id) => viewApp(id)],
  run: ['run', (id) => viewRun(id)],
};
let current = '';
let runningId = null;

function parseHash() {
  const [, name = '', arg = ''] = location.hash.split('/');
  return { name: name in routes ? name : '', arg: decodeURIComponent(arg) };
}

function render() {
  const { name, arg } = parseHash();
  const [key, fn] = routes[name];
  // Don't reload a running app's iframe on unrelated rerenders.
  if (key === 'run' && current === 'run' && runningId === arg) return;
  current = key;
  runningId = key === 'run' ? arg : null;
  document.body.dataset.view = key;
  view.innerHTML = fn(arg);
  for (const a of document.querySelectorAll('.tabbar a')) a.classList.toggle('active', a.dataset.tab === (key === 'app' ? 'dev' : key));
  bind();
}

function rerenderIf(...keys) {
  if (keys.includes(current)) render();
}

function bind() {
  $('#refresh')?.addEventListener('click', () => refresh({ force: true }));
  $('#run-reload')?.addEventListener('click', () => { const f = $('iframe.run'); f.src = f.src; });

  for (const el of document.querySelectorAll('[data-open]')) {
    el.addEventListener('click', (e) => {
      if (prefs.openMode !== 'direct') return;
      const a = apps.find((x) => x.id === el.dataset.open);
      if (a?.url) { e.preventDefault(); location.href = a.url; }
    });
  }

  for (const r of document.querySelectorAll('input[name=open]')) {
    r.addEventListener('change', () => { prefs.openMode = r.value; });
  }

  $('#clear-cache')?.addEventListener('click', () => {
    clearCache();
    status.clear();
    toast('Cache cleared');
    refresh();
  });

  const form = $('#token-form');
  if (form) {
    const out = $('#token-status');
    const check = async () => {
      if (!token.get()) { out.textContent = 'No token: only public repos, 60 requests/hour.'; return; }
      out.textContent = 'Checking…';
      try {
        const me = await whoAmI();
        out.innerHTML = `Signed in as <b>${esc(me.login)}</b> · ${esc(me.remaining)}/${esc(me.limit)} requests left this hour.`;
      } catch (e) { out.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      token.set($('#token').value);
      clearCache();
      status.clear();
      render();
      refresh({ force: true });
      toast('Token saved');
    });
    $('#token-clear')?.addEventListener('click', () => {
      token.set('');
      clearCache();
      status.clear();
      render();
      refresh({ force: true });
      toast('Token removed');
    });
    check();
  }
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 1800);
}

// ---------- start ----------

window.addEventListener('hashchange', render);

try {
  await loadApps();
} catch (e) {
  view.innerHTML = `<p class="err">Could not load apps.json: ${esc(e.message)}</p>`;
  throw e;
}
render();
refresh();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js');
}
