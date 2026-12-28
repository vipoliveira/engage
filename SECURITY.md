# Security Policy

## Reporting a vulnerability

Report vulnerabilities privately. Do not open a public GitHub issue, pull request, or discussion.

Use GitHub Security Advisories / Private Vulnerability Reporting:

https://github.com/vipoliveira/engage/security/advisories/new

Include a description of the issue, steps to reproduce, affected version or commit, and any proof of concept that does not expose other people's data. You will receive an acknowledgement after the report is reviewed. Please give the maintainer a reasonable window to investigate and ship a fix before any public disclosure.

## Security and privacy model

Engage is a Chrome Manifest V3 extension that triages unreplied X replies, quote posts, and DMs.

- **100% local execution.** Capture and triage run in the browser against the DOM of pages on `x.com` (and `twitter.com` when that host is used). The free unlock gate depends only on following `@vipoliveiraxyz`, read from the local DOM of that X profile. Starring `https://github.com/vipoliveira/engage` is optional: if the user opens that page, Engage reads its local DOM to see whether the Star control is already in the starred state, and the result never affects the unlock. There is no Engage backend.
- **Zero X API calls and zero external servers or telemetry.** The extension does not call the X API, does not send analytics, and does not contact any remote service operated by this project.
- **Zero collection, reading, or transmission of cookies, auth tokens, passwords, or session credentials.** Engage does not use the `cookies` permission, does not read `document.cookie`, and does not inspect password or PIN field values. On X Chat lock screens it only detects that a PIN/password input is present so the scan can skip DMs and continue.
- **Strictly read-only triage.** Engage never posts, replies, reposts, likes, or sends DMs on the user's behalf. Queue actions (**Abrir no X**, **Respondido**, **Ignorar**) only open a URL or update local status.

Captured queue data (handles, display names, excerpts, tweet/conversation IDs, URLs, timestamps, unread counts, and the detected or overridden account handle) is stored in `chrome.storage.local` on the user's machine, isolated by normalized handle. That data is not transmitted off-device by the extension.

## Manifest permissions

These justifications match `manifest.json` in this repository.

### `permissions`

| Permission | Why it is declared | How Engage uses it |
| --- | --- | --- |
| `sidePanel` | The triage UI is a Chrome Side Panel (`side_panel.default_path`: `sidepanel.html`). | Opens the panel when the toolbar icon is clicked (`chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`). |
| `storage` | Queue state must survive browser restarts without a remote database. | Reads and writes `chrome.storage.local` keys `engaje:meta` and `engaje:account:<handle>`. Does not use `chrome.storage.sync`. |
| `tabs` | Sync and the retroactive scan must find X tabs, read their URLs, message content scripts, and open or navigate X pages. The unlock gate also finds the creator profile tab, and its optional star shortcut finds the Engage repository tab. | `chrome.tabs.query` for `https://x.com/*`, `https://twitter.com/*`, and `https://github.com/vipoliveira/engage*`, `chrome.tabs.get`, `chrome.tabs.sendMessage`, `chrome.tabs.create`, and `chrome.tabs.update`. Also used with `chrome.windows.update` to focus an existing notifications, profile, or repository tab. |
| `activeTab` | Declared in the manifest. | The current implementation does not call APIs that rely on `activeTab` alone. Tab discovery and messaging use `tabs` plus the host permissions below, because a scan must reach X tabs that may not be the focused tab. |
| `scripting` | A tab opened before the extension loaded may not have the content script. | If `chrome.tabs.sendMessage` fails, Engage injects `content.js` with `chrome.scripting.executeScript` and retries capture or scroll. Injection is limited to tabs already matched as X URLs. |

### `host_permissions`

| Host | Why it is declared | How Engage uses it |
| --- | --- | --- |
| `https://x.com/*` | Capture, handle detection, and the local scan run on X pages the user already has open or that Engage opens for notifications, profile threads, and messages. | Content scripts match this origin. Host access lets the service worker read tab URLs and message those pages. No requests are made to X HTTP APIs. |
| `https://twitter.com/*` | X still serves some sessions and redirects on `twitter.com`. | Same DOM capture and tab matching as `x.com`. |
| `https://github.com/vipoliveira/engage*` | The gate screen offers an optional invite to star `vipoliveira/engage` and replaces it with a thank-you once the star is detected. It is never required to unlock. | Strictly scoped to that repository path. Engage reads the local Star button DOM (`Unstar this repository`, visible `Starred` state, and related attributes). It does not request `https://github.com/*`, does not call the GitHub API, and never clicks Star. |

Content scripts are registered only for the X HTTPS origins and for `https://github.com/vipoliveira/engage*` (`content_scripts.matches`). Engage does not request `<all_urls>`, `cookies`, `webRequest`, `identity`, or any permission that would expose credentials or traffic to other sites. The GitHub host permission is used exclusively to find the Engage repo tab and check its local DOM Starred state for the optional invite, with zero external requests and zero automatic clicks.
