# 0010. Scheduled recipes run from launchd and pause on disk

- Status: accepted
- Date: 2026-12-05
- Feature: recipe-generator (technical-design.md, Decision Log D-1, D-2, D-3, D-5, D-7, D-19)
- Supersedes: the thin build's D4 (a schedule is saved but runs only on demand; `.sdlc/recipe-generator/progress.yaml`)

## Context
The user wants recipes to run on a schedule even when Commonplace is closed (full-lane FL-4), and a run that reaches a step needing their yes to wait for them (FL-5). The recipes helper exists only while `vite` or `vite preview` runs, so it cannot start a scheduled run by itself.

## Decision
Each scheduled recipe has one LaunchAgent, `~/Library/LaunchAgents/com.commonplace.recipe.<uuid>.plist`, written and removed only by the recipes server. It holds absolute `node` and `claude` paths and one `StartCalendarInterval` per chosen weekday. It starts `node server/recipes/scheduled.ts <uuid>`, which uses the same `Runs` and `RecipeStore` as the helper. A run that reaches an asking pipe saves itself under `~/.commonplace/runs/` as `waiting`, with its own copy of the pipeline and inputs, and the process exits. Allow once in the app resumes it from that pipe. Expiry is lazy: a run waiting more than 24 h reads as `stopped`, and one `running` without an update for 2 h reads as `failed`. A firing is skipped while a run of the same recipe is running or waiting.

## Rejected
Calling the Vite helper over HTTP from launchd (fails when Commonplace is closed). Keeping the run process alive for 24 h (fragile across sleep and restarts). cron (no catch-up after sleep).

## Consequences
- Scheduled runs need Chrome open with Claude in Chrome; otherwise the run fails with "Scheduled run didn't start".
- Recipes are macOS-only for scheduling.
- Delete all and deleting a recipe must boot out and remove the job before removing files.
- Runs are files, so they survive restarts; the app reads them to show "Recipes · N waiting".
