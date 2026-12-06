# Lama Hub

One home-screen app for all my apps: a **launcher**, a **dev dashboard** and a light **super-app** shell.

Live at <https://landama2.github.io/lama-hub/> once Pages is enabled (see Setup).

- **Apps:** a grid of every app. Tapping one opens it inside the hub, with a bar on top to come back, or goes straight to it (switch this in Settings).
- **Dev:** each repo's CI status, open issues and PRs, latest release, last commit, and whether the live site answers. Failing builds and open PRs sort to the top.
- **Settings:** your GitHub token and how apps open.

Plain HTML, CSS and JS modules: no build step and no dependencies. It is an installable PWA and works offline.

## Adding an app

Add an entry to [`apps.json`](apps.json) and push:

```json
{
  "id": "my-app",
  "name": "My App",
  "description": "One line about it.",
  "url": "https://landama2.github.io/my_app/",
  "repo": "landama2/my_app",
  "icon": "https://landama2.github.io/my_app/icon-192.png",
  "color": "#3b6fd8",
  "tags": ["utility"]
}
```

Only `name` is required. `id` defaults to a slug of the name, `color` to one derived from the id, and a missing or broken icon shows initials. Leave out `url` for something with no live site, or `repo` for something not on GitHub.

## Private repos: the token

The site is public and contains no secrets. To see private repos, and to get 5,000 instead of 60 API requests an hour, paste a GitHub token in **Settings** on each device. It is kept in that browser's `localStorage` and sent only to `api.github.com`.

Create a **fine-grained token** (GitHub → Settings → Developer settings → Fine-grained tokens) with these settings:
- Repository access: all repositories, or the ones in the hub.
- Permissions, all read-only: Actions, Contents, Issues, Metadata, Pull requests.

> All my apps are served from `landama2.github.io`, so they share one browser origin and can read each other's `localStorage`, including the token. That's fine while they are all my own code. It's the reason to keep the token read-only and give it an expiry.

## Setup (once)

1. Merge into `main`.
2. In the repo, go to **Settings → Pages → Source** and choose **GitHub Actions**.
3. The `Deploy to GitHub Pages` workflow runs tests and publishes on every push to `main`.
4. Open the site on your phone and choose **Add to Home Screen** or **Install**.

## Develop

```sh
npm test     # unit tests for lib.js and a check of apps.json
npm start    # http://localhost:8130
```

| File | What it is |
| --- | --- |
| `apps.json` | the app list |
| `app.js` | views and routing (`#/`, `#/dev`, `#/app/<id>`, `#/run/<id>`, `#/settings`) |
| `github.js` | GitHub API calls, a 10-minute cache, the token |
| `lib.js` | pure helpers (tested) |
| `sw.js` | offline cache for the hub's own files only |

## Ideas for later

- Read each app's `manifest.webmanifest` to fill in its name, icon and colour automatically.
- A "New app" button that opens a GitHub issue or PR adding to `apps.json`.
- A shared design kit or template repo for new PWAs, so they all deploy the same way.
- Notes and TODO per app, kept in `localStorage` or as GitHub issues with a label.
