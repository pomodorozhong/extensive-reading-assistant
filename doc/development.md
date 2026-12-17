# Development

How to run, test, verify, and deploy the app. For what the app does, see the [README](../README.md) and [Features](features.md).


## Run locally

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`).

Build a production bundle with `npm run build`. Preview it with `npm run preview`.

Run `npm run test:dictionary` to check that inflected words such as *met*, *children*, and *happier* find their base-form definitions, and that a word a story writes in lowercase, such as *banks*, finds the base word rather than a name. It rebuilds the bundled WordNet files first. It also checks that every token of the [dictionary audit](dictionary-audit.md) sample still shows the gloss it was last judged on. `tests/level-definitions.test.mjs`, in the same script, checks the definitions chosen for each Settings level, that every learner definition uses only A1 and A2 words, and that saved definitions are looked up again when the level changes.

Run `npm run audit:dictionary` after changing the dictionary to see which sample glosses changed and the share of bad lookups. Add `-- --write` to record the new glosses in `doc/dictionary-audit-sample.tsv`; the changed rows get `?` in its `verdict after` column, to be judged again by reading each gloss against its sentence (`OK`, or the audit's codes `W`, `P`, `U`, `M`, `E`).

## End-to-end tests

Run `npm run test:e2e` to drive the production build in Chromium with [Playwright](https://playwright.dev/). It builds the app, serves it with `npm run preview` on port 4173 (or reuses a server already running there), and walks through the core flows: opening a starter story, saving a word and seeing its meaning, finding it in Vocabulary, taking the exam after a story, keeping Settings and the reading text size across a reload, and exporting a backup in one browser context and importing it in another, moving a 400-story `localStorage` library to IndexedDB with a timed word tap, showing a message instead of an empty library when IndexedDB fails after the move, and keeping a story that a tab still on the version before the move saved to `localStorage`. The first run needs the browser: `npx playwright install chromium`.

No test needs a Gemini key. Each test starts with empty browser storage, and the network is stubbed: requests to the preview server go through, and any other request is aborted and fails the test, so a test can never reach a real provider. Console errors fail the test too, which catches Content Security Policy violations in the production build. The service worker is blocked so the stub sees every request; offline reading and generation through the loopback fixture are not covered yet (#60). The tests live in `e2e/`, with the shared stub in `e2e/fixtures.ts`.

## Verify generation without a live API

Run `npm run test:backup` for backup files: a round trip, importing into a library with some of the same stories, merging exam progress, refusing malformed and future-version files, and leaving storage unchanged when a write fails.

Run `npm run test:storage` for the IndexedDB library ([`indexeddb-store.ts`](../src/lib/indexeddb-store.ts)), with [`fake-indexeddb`](https://github.com/dumbmatter/fakeIndexedDB) in Node: moving a `localStorage` library over once (also with two tabs starting together, and with `localStorage` too full for the marker until the old entries are removed), keeping `localStorage` when IndexedDB cannot open or never answers, refusing to start empty once the library has moved, writing only the records a word tap changed, discarding a refused save whole, importing a backup made before the move, merging saves that a tab still on the version before the move writes to `localStorage` afterward, and another tab's save, including one read again while this tab saves.

Run `npm run test:exam` for exam question parsing, vocabulary question building, explanations, and scoring.

Run `npm run test:generation` for mocked request, parsing, persistence, legacy-story, and credential-exclusion checks. No Google requests are made by these tests.

The generation tests give each test a fresh in-memory `localStorage` Map and replace `fetch` with a controlled response. Reuse this pattern for draft and recovery checks so tests stay isolated and cannot send a real provider request.

For a complete browser walkthrough, start these in separate terminals:

```bash
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
npm run dev:gemini-fixture
```

Use a disposable browser context at `http://127.0.0.1:5174`. In Settings, set the API base URL to `http://127.0.0.1:5175/v1beta` and the API key to the synthetic value `era-local-fixture`. Return to New Story, choose a topic, a text type, B1, and 5 min, then select Generate Story. Story View should open **Generation options fixture** at B1, with text confirming the received topic, text type, tone, point of view, level, 5-minute request, and 400–600-word target. Reload to verify the saved story, then try other lengths. The loopback fixture accepts only the synthetic key and never forwards requests. It returns a short diagnostic story, not a sample of Gemini quality or requested length.

## Library storage

Pages read stories and Vocabulary synchronously through [`storage.ts`](../src/lib/storage.ts), which keeps them in a `LibraryStore` ([`library-store.ts`](../src/lib/library-store.ts)). `src/main.tsx` opens the IndexedDB store before the first render; it loads the library into memory, so reads stay synchronous, and each write diffs against that copy and puts only the changed records. The Node tests, and browsers where IndexedDB fails to open before the library has moved, use the `localStorage` store, which keeps the format of earlier versions, so the other unit suites seed `era.v1.stories` directly. Settings and everything else stay in `localStorage`. A tab still running a version from before the move keeps saving to the old `localStorage` entries; on each start, `mergeOldTabSaves` merges what it finds there with the backup import's rules and removes it.

## Content Security Policy

Production builds (`npm run build`) add a Content Security Policy `<meta>` tag defined in `vite.config.ts`. It allows scripts only from the app itself, blocks inline scripts, and lets the page connect only to its own origin and Google's Gemini API, so injected code cannot send a stored key elsewhere. Styles allow inline attributes because Radix Themes and React use them. The development server has no policy because Vite injects inline scripts for hot reload. A `<meta>` policy cannot set `frame-ancestors`; that needs a response header, which GitHub Pages does not allow.

To check it, run `npm run build && npm run preview` and watch the browser console for Content Security Policy errors while reading a story, looking up a word, and opening each page.

## Word positions

Saved words point back to their story by token position: each Vocabulary source stores a `tokenIndex` into the story's tokens from [`src/lib/tokenize.ts`](../src/lib/tokenize.ts), and Story View's word marks use the same positions. Changing how `tokenize` splits text shifts every stored position and breaks the links in existing data, so keep it as it is. To draw something new in a story, such as the `***` section breaks of the starter stories, handle it at render time in Story View instead of adding new token types.

## Text styles and panel spacing

Panel text uses a small set of text styles modeled on SwiftUI's, defined at the top of `src/index.css`: `text-title3`, `text-headline`, `text-body`, `text-callout`, `text-subheadline`, `text-footnote`, and `text-caption`, each with one size, weight, and line height, plus `text-secondary` for grey secondary text. Use these classes for new panel text instead of picking Radix `size` and `weight` props one by one, so the hierarchy reads the same on every screen. Story View's Vocabulary card is the first user; the other screens will move to them as they take on 美幸's look.

Story panels share one padding, `--panel-padding` (16 px, then 24 px from 640 px wide and 32 px from 1024 px), so panels side by side start their contents at the same height. It is set in pixels because Radix defines its `--space-*` values on its own root element, not on `:root`.

## Mockup themes (design review)

A theme system for the design review with 美幸 and 啟平, kept behind a prototype flag. It is a mockup to look at together in the running app, not a finished feature. Without the flag the app looks and behaves exactly as before: no switcher, no hotkey, no restyle, and the bundled theme fonts are never downloaded.

- **Turning it on:** add `?prototype=1` to the URL, either inside the hash route (`#/stories?prototype=1`) or before it (`/?prototype=1#/stories`). The app remembers this on the device (`localStorage` key `era.mockup.prototype`), so later links without the flag stay in prototype mode. Open any URL with `?prototype=0` to turn it off and forget it.
- **Switching:** in prototype mode, press **T** for the next theme and **Shift+T** for the previous one (ignored while typing in a text field or menu), or pick one in the small **Mockup** switcher in the bottom-left corner. The choice is kept in `localStorage` under `era.mockup.theme`.
- **Themes:** **Current** is the app as it is, for comparison; **Meadow** (the default in prototype mode) follows 美幸's 2026-12 mockup (green `#1E6A57`, Literata and Instrument Sans); **Clay** (terracotta on warm cream, Source Serif 4 and Figtree) and **Harbor** (ink blue on misty paper, Newsreader and Nunito) are alternatives in the same spirit. They are listed in [`src/theme/themes.ts`](../src/theme/themes.ts) with their Radix Themes settings.
- **Tokens:** the colour, font, and shape tokens (`--era-accent`, `--era-page`, `--era-font-reading`, `--era-radius-panel`, and so on) are defined per theme in [`src/theme/tokens.css`](../src/theme/tokens.css), which also passes them on to Radix Themes, and [`src/theme/prototype.css`](../src/theme/prototype.css) restyles the screens with them. Every rule there starts with `html[data-era-theme]`, an attribute set only in prototype mode with Meadow, Clay, or Harbor chosen, so keep new mockup styles under that selector and leave `src/index.css` as the normal app.
- **Fonts:** bundled from Fontsource ([`src/theme/fonts.css`](../src/theme/fonts.css), Latin subset only) rather than Google Fonts, because the Content Security Policy allows only the app's own origin. The service worker precaches the `.woff2` files, so the themes keep their fonts offline; outside prototype mode no rule uses them, so the browser never fetches them.
- **Tests:** `e2e/prototype.spec.ts` checks that the switcher, the hotkey, and the fonts are absent without the flag, and that both URL styles turn prototype mode on and `?prototype=0` turns it off.

## GitHub Pages

This repo deploys the production build with GitHub Actions. Hash-based routes (`#/stories`, `#/settings`) work on Pages without extra rewrite rules. The Vite `base` path is set automatically from the repository name.

1. Push to `main` (or run the **Deploy to GitHub Pages** workflow).
2. In the GitHub repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. After the workflow succeeds, the site is at `https://<user>.github.io/<repo>/`.

Every pull request runs the **Checks** workflow: `npm run lint`, `npm run build`, every `test:*` suite except `test:e2e`, and the end-to-end tests. Run them all locally before pushing, even ones that look unrelated: `test:level-check` also builds New Story drafts, so a new generation choice can break it. A deploy runs the same checks first and stops if any fail. Third-party actions are pinned to full commit hashes, and Dependabot proposes updates to them weekly. To block merging until the checks pass, require the **Checks** status in a branch ruleset for `main` (a repository setting, not part of this code).

To override the asset base path, set `VITE_BASE` (for example `/` for a custom domain at the site root).
