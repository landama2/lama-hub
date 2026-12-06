import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeApps, slug, initials, ciState, summarize, timeAgo, attentionScore } from '../lib.js';

test('apps.json in the repo is valid', () => {
  const raw = JSON.parse(readFileSync(new URL('../apps.json', import.meta.url), 'utf8'));
  const warnings = [];
  const apps = normalizeApps(raw, (w) => warnings.push(w));
  assert.deepEqual(warnings, []);
  assert.equal(apps.length, raw.length);
  for (const a of apps) assert.match(a.url, /^https:\/\//, `${a.name} needs an https url`);
});

test('normalizeApps fills defaults and drops bad entries', () => {
  const warnings = [];
  const apps = normalizeApps([
    { name: 'My App' },
    { name: 'Bad', repo: 'not a repo' },
    { description: 'no name' },
    { name: 'My App' },
  ], (w) => warnings.push(w));
  assert.equal(apps.length, 1);
  assert.equal(apps[0].id, 'my-app');
  assert.deepEqual(apps[0].tags, []);
  assert.ok(apps[0].color);
  assert.equal(warnings.length, 3);
  assert.throws(() => normalizeApps({}));
});

test('slug and initials', () => {
  assert.equal(slug('Card Wallet'), 'card-wallet');
  assert.equal(slug('Žluťoučký kůň'), 'zlutoucky-kun');
  assert.equal(initials('Card Wallet'), 'CW');
  assert.equal(initials('touchline'), 'TO');
  assert.equal(initials(''), '?');
});

test('ciState', () => {
  assert.equal(ciState(undefined), 'none');
  assert.equal(ciState({ status: 'in_progress' }), 'running');
  assert.equal(ciState({ status: 'completed', conclusion: 'success' }), 'ok');
  assert.equal(ciState({ status: 'completed', conclusion: 'failure' }), 'fail');
  assert.equal(ciState({ status: 'completed', conclusion: 'cancelled' }), 'fail');
});

test('summarize separates PRs from issues', () => {
  const s = summarize({
    repo: { private: true, html_url: 'https://github.com/a/b', default_branch: 'main', pushed_at: '2026-12-01T00:00:00Z', open_issues_count: 5 },
    commits: [{ sha: 'abcdef1234', html_url: 'u', author: { login: 'me' }, commit: { message: 'Fix thing\n\nbody', committer: { date: '2026-12-01T00:00:00Z' } } }],
    pulls: [{}, {}],
    runs: { workflow_runs: [{ status: 'completed', conclusion: 'success', name: 'Deploy', html_url: 'r', updated_at: '2026-12-01T00:00:00Z' }] },
  });
  assert.equal(s.prs, 2);
  assert.equal(s.issues, 3);
  assert.equal(s.lastCommit.message, 'Fix thing');
  assert.equal(s.lastCommit.sha, 'abcdef1');
  assert.equal(s.ci.state, 'ok');
  assert.equal(s.release, null);
  assert.equal(s.private, true);
});

test('summarize copes with an empty repo', () => {
  const s = summarize({ repo: { html_url: 'x' } });
  assert.equal(s.lastCommit, null);
  assert.equal(s.ci.state, 'none');
  assert.equal(s.issues, 0);
});

test('timeAgo', () => {
  const now = Date.parse('2026-12-06T12:00:00Z');
  assert.equal(timeAgo('2026-12-06T11:59:50Z', now), 'just now');
  assert.equal(timeAgo('2026-12-06T11:00:00Z', now), '1h ago');
  assert.equal(timeAgo('2026-12-03T12:00:00Z', now), '3d ago');
  assert.equal(timeAgo(null, now), '');
});

test('attentionScore puts failing CI first', () => {
  const fail = { ci: { state: 'fail' }, prs: 0, issues: 0 };
  const busy = { ci: { state: 'ok' }, prs: 3, issues: 10 };
  assert.ok(attentionScore(fail) > attentionScore(busy));
  assert.equal(attentionScore(null), 0);
});
