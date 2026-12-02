# 0007. Link titles are fetched by a same-origin endpoint

- Status: accepted
- Date: 2026-12-03
- Feature: url-notes (technical-design.md, Decision Log D-1, D-4, D-9)
- Amends: 0001

## Context
A link added as a note should arrive with its page's title and summary (spec R-004). A web page cannot read most other sites (CORS), and the CSP allows connections only to the app's own origin. ADR 0001 says there is no backend.

## Decision
The app asks its own origin, `GET /api/page-meta?url=`, and a small handler (`server/pageMeta.ts`) fetches the page and returns `{ title, summary }`: `og:title` then `<title>`, `og:description` then `meta[name=description]`, YouTube through its public oEmbed. It is mounted into Vite's dev and preview servers. It fetches https links only. Where no endpoint exists (a static host, the demo), the fetch fails and the user types the title.

## Consequences
- The CSP stays `connect-src 'self'`; no third party sees the links.
- ADR 0001 is amended: still no server for data, but one optional same-origin endpoint that reads public pages.
- A static deployment saves links without fetching their titles.
- Accepted risk (spec RK-4): an https link to a private address is fetched.
