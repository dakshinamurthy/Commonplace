# Commonplace

Commonplace turns screenshots and links into searchable, linked notes. It runs on your computer with no account. Your notes, screenshots and tags stay on this computer, in a local DuckDB file; the app only goes online to fetch the title of a link you add.

**Status:** prototype MVP. It was built with BoB, and the review verdict was Approve.

## What it does

- **+ New:** add a screenshot (**Upload**) or a link (**URL**) from any screen. A link's title and summary are fetched from the page at once; if the page can't be read, you type them.
- **Inbox:** your drafts as a grid of cards; open one to review it beside the others. Upload a screenshot (PNG, JPEG or WebP, up to 10 MB), read its text and links with on-device OCR, and review the draft before keeping it. Links that wrap across lines are joined, and bare home pages such as `x.com` are skipped.
- **Classify screenshots:** after OCR, each screenshot from Upload or Folder watch is classified by your local `claude` command as content, a recipe or a prompt set. Only the text is sent, never the image. A recipe draft offers **Make a recipe**; a prompt-set draft offers **Keep as prompts** or **Make a recipe**. If Claude can't answer, the draft is **Not classified**, with **Retry**. A screenshot with no text, or one Claude marks unsafe, is **Ignored**: Upload and Sync say so, and the store server logs each unsafe one (ADR 0015).
- **Notes:** full-text search, editing, deleting a note or one of its URLs, links and backlinks, related-note suggestions, and a "you may already have this" warning.
- **Graph:** your saved links between notes, with a keyboard-friendly list beside it.

Your data is stored in a DuckDB file (`data/commonplace.duckdb`) by a small local server that only answers this machine, so anyone who can open that file can read your notes.

## Run it

You need Node 22.18 or later: the local store runs its TypeScript directly, which Node supports from 22.18. CI uses Node 22, and `.nvmrc` pins the same.

```bash
npm ci
npm run store      # the local DuckDB store, http://127.0.0.1:5180; leave it running
npm run dev        # http://localhost:5173, in a second terminal
```

The first time the app opens against the store, it moves any notes this browser kept before (IndexedDB) into DuckDB, once.

The OCR language data and worker are copied into `public/ocr/` on every `dev` and `build`.

To add PDFs, run `npm run pdf:setup` once per clone (it needs `python3` and the network once). It makes the project's own `.venv` from `server/pdf/requirements.txt`, refuses any package not in `server/pdf/allowed-packages.txt`, audits the result with `pip-audit`, and downloads the converter's models (about 670 MB) into `.models/`, checked against `server/pdf/SHA256SUMS`. PDFs are then converted offline. After a deliberate upgrade, `npm run pdf:setup -- --update` rewrites the checksums. Setup writes `.models/.setup-complete` last; without it, or after `server/pdf/requirements.txt` changes, uploads answer that PDF conversion is not set up. A clone set up before that marker existed can write it offline with `npm run pdf:setup -- --verify`.

| Command | What it does |
|---------|--------------|
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve `dist/` with the production security headers |
| `npm run store` | The local DuckDB store; `COMMONPLACE_DB` picks the file (default `data/commonplace.duckdb`) |
| `npm run eval:classify` | Runs the screenshot classifier on the golden set with real `claude` calls and records the scores |
| `npm run store:sample` | Insert three linked sample notes and print them back; run it with the store stopped |
| `npm run lint` | ESLint, including the readable-code limits |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright) on the dev and preview builds, against their own store (`data/e2e.duckdb`) |

CI in `.github/workflows/` runs lint, typecheck, unit tests, `npm audit` and the preview E2E tests against their own DuckDB store.

## Deploying

Link titles come from a small endpoint, `/api/page-meta`, which `npm run dev` and `npm run preview` serve on the app's own address (ADR 0007). It fetches https pages only. A plain static host has no such endpoint, so there links are saved without a fetched title and you type it.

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
e2e/         Playwright tests
public/      OCR assets
```

- **Architecture:** [`docs/architecture.md`](docs/architecture.md) lists the modules and which module may use which.
- **Design decisions:** [`docs/adr/`](docs/adr/).
- **Known issues:** [`docs/issues/`](docs/issues/).
- **Spec, design, test plan and reviews:** [`.sdlc/commonplace-prototype/`](.sdlc/commonplace-prototype/).
