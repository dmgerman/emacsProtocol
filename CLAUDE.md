# emacsProtocol — Chrome Extension

Sends browser content to a running Emacs instance over HTTP (default
`http://localhost:9129`).

## Files

- `manifest.json` — MV3 manifest. Declares permissions, the
  ChatGPT-only content script, and the keyboard commands.
- `background.js` — service worker. Owns the HTTP calls to Emacs and
  the context-menu / keyboard-command plumbing.
- `popup.html` / `popup.js` — toolbar popup UI.
- `options.html` / `options.js` — options page (configures the Emacs
  endpoint).
- `content-chatgpt.js` — content script injected into
  `https://chatgpt.com/*`. Walks a ChatGPT conversation by scrolling
  the virtualized chat container top-to-bottom and assembling the full
  transcript. **The non-obvious parts of this file are documented
  separately in `ai/chatgpt.md`** — read that before changing
  scrolling, collection, or ordering logic.

## Commands (declared in `manifest.json`)

`org-capture`, `org-roam-capture`, `eww`, `save-page`, `save-chatgpt`,
`youtube`, `youtube-transcript`. The shortcuts themselves are bound by
the user in `chrome://extensions/shortcuts`.

## Debugging the ChatGPT scraper

`content-chatgpt.js` has a `DEBUG` constant at the top. Set it to
`true` to get `[chatgpt-extract] ...` traces in the page console
(DevTools on the ChatGPT tab, not the extension console). Includes a
per-turn dump at the end with section counts and content sizes — useful
for diagnosing partial captures.

## Conventions

- Git: never commit without explicit user request (see parent
  `CLAUDE.md`).
- Don't introduce build tooling. This extension is plain JS loaded
  directly by the browser.
