# Commonplace

Commonplace turns screenshots into searchable, linked notes and tells you whether a video is worth watching. It runs entirely in your browser. There is no server and no account, and nothing leaves your machine.

**Status:** prototype MVP. It was built with BoB, and the review verdict was Approve.

## What it does

- **Inbox:** upload a screenshot (PNG, JPEG or WebP, up to 10 MB), read its text with on-device OCR, and review the draft before keeping it.
- **Notes:** full-text search, editing, links and backlinks, related-note suggestions, and a "you may already have this" warning.
- **Graph:** your saved links between notes, with a keyboard-friendly list beside it.
- **Worth watching?:** record what you found in a video, then classify it as Watch, Skim or Skip using the rules in [`public/rules/viewing-rules.md`](public/rules/viewing-rules.md). You can load your own rules file for the current tab.
- **Export:** a `.zip` of Markdown notes with standard relative links, readable in any Markdown viewer.

Your data is stored in this browser's IndexedDB, so anyone using the same browser profile can read your notes. Export regularly.

## Run it

You need Node 20.19+ or 22.12+, the range Vite supports. CI uses Node 22, and `.nvmrc` pins the same.

```bash
npm ci
npm run dev        # http://localhost:5173
```

The OCR language data and worker are copied into `public/ocr/` on every `dev` and `build`.

| Command | What it does |
|---------|--------------|
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve `dist/` with the production security headers |
| `npm run build:demo` | Build a single-file demo, `dist-demo/commonplace-demo.html`. Upload is disabled in the demo; everything else works. |
| `npm run lint` | ESLint, including the readable-code limits |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright) on the dev, preview and demo builds |

CI in `.github/workflows/` runs lint, typecheck, unit tests, `npm audit` and the preview and demo E2E tests.

## Deploying

Commonplace is a static site. Serve `dist/` from **its own origin**: a separate subdomain, not a path on a site that hosts other apps. Each origin gets its own IndexedDB, so this keeps your notes apart from other apps' data.

The page sets its Content Security Policy in a `<meta>` tag. A `<meta>` tag can't set `frame-ancestors`, so your host must send the full policy as a header, with `frame-ancestors 'none'` added, plus two more headers:

```
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; style-src 'self'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
```

`frame-ancestors 'none'` stops other sites from framing the app, which could otherwise trick a click on **Delete all data**. `npm run preview` sends exactly these headers; the policy is defined in `vite.config.ts`.

## Project layout

```
src/
  ui/        screens, routing, rendering (all user text is rendered as text)
  capture/   upload checks, drafts, URL detection
  ocr/       the Tesseract worker
  notes/     notes, links, settings, delete-all; all IndexedDB access
  search/    full-text index
  related/   related notes and repeated ideas
  rules/     parsing and applying the viewing rules
  export/    Markdown .zip export
e2e/         Playwright tests
public/      OCR assets and the default viewing rules
```

- **Architecture:** [`docs/architecture.md`](docs/architecture.md) lists the modules and which module may use which.
- **Design decisions:** [`docs/adr/`](docs/adr/).
- **Known issues:** [`docs/issues/`](docs/issues/).
- **Spec, design, test plan and reviews:** [`.sdlc/commonplace-prototype/`](.sdlc/commonplace-prototype/).
