# 0009. Saved Instagram items come from the official export

- Status: accepted
- Date: 2026-12-04
- Feature: instagram-import (technical-design.md, Decision Log D-1, D-6, D-10, D-11)

## Context
The user wants their saved Instagram reels and posts in Commonplace. Instagram has no API for saved items. Logging in or scraping breaks Instagram's terms, risks the account and would mean storing a password.

## Decision
Commonplace never logs in to, scrapes or calls Instagram. The user downloads Instagram's own "Download your information → Saved, JSON" export and picks it in the app. The browser reads it: a bare `saved_posts.json`, or from a `.zip` (read with `fflate`, pinned) only `saved_posts.json` and `saved_collections.json`. The file is never uploaded. Limits: the file is at most 50 MB, each entry at most 20 MB decompressed, and at most 5,000 items. Only https `instagram.com` links to `/p/`, `/reel/` or `/tv/` are accepted, normalised to `https://www.instagram.com/<kind>/<code>/`.

## Rejected
Logging in or scraping (terms, account risk, password storage). The Graph API (no saved items). Writing our own zip reader (more code to get right than a small, pinned library).

## Consequences
- Imports are manual and only as fresh as the user's last export.
- No captions or images: the export has none. Captions via oEmbed are a later decision.
- Instagram may change the export's shape; the parser ignores unknown fields and fails with a clear message.
- One new dependency, `fflate`, runs in the browser only.
