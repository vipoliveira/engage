# Contributing

Thanks for helping with Engage. Keep changes small, local-only, and easy to review.

## Local development

Requirements:

- Node.js 22 or newer
- npm
- Google Chrome

```bash
npm ci
# or: npm install
npm run build
```

Load the unpacked extension:

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this repository's `dist/` directory.

Rebuild after source changes, then reload Engage on `chrome://extensions`.

## Checks before opening a PR

All of the following must pass:

```bash
npm run typecheck
npm test
npm run build
```

## Pull requests

- Target `main`.
- Keep each PR small and focused on one change.
- Describe what changed and how you verified it.
- Do not mix unrelated refactors with a bug fix or feature.

## Changes that will not be accepted

PRs will not be accepted if they introduce:

- X action automation, including auto-reply, auto-post, auto-DM, auto-like, or auto-repost
- External telemetry, analytics, or any call to servers outside the local browser session on X
- Collection, reading, storage, or transmission of cookies, credentials, auth tokens, or passwords

Engage stays a local, read-only triage tool. See [SECURITY.md](SECURITY.md) for the security and privacy model.
