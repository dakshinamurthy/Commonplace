# 0002. TypeScript, React and Vite

- Status: accepted
- Date: 2026-12-01
- Feature: commonplace-prototype (technical-design.md, Decision Log D-2)

## Context
Greenfield app that also needs a single-file standalone demo build.

## Decision
TypeScript + React 18, built with Vite; Vitest and Playwright for tests.

## Rejected
Svelte (smaller ecosystem for the libraries chosen); plain JS (no type safety).

## Consequences
Two builds from one codebase (`build`, `build:demo`). Code: `package.json`, `vite.config.ts`.
