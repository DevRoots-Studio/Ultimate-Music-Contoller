# 0001: Bots, API, dashboard and website live in one pnpm and Turborepo repository

Status: accepted
Date: 2026-12-31

## Why

The controller, the API and the dashboard shared a folder, but not their tools: versions, checks and ways to start were separate. A website was about to be added.

## Decision

One repository with pnpm workspaces. `apps/` is started, `packages/` is shared. Turborepo runs the tasks in the right order and skips what didn't change. Every version is written once, in the catalog of [pnpm-workspace.yaml](../../pnpm-workspace.yaml).

Imports only point downwards: `brand` ← `core` ← `player` ← `bot`, and `core` ← `api` ← `bot`. The dashboard takes nothing but types from the API. The website takes only the logo.

## What follows

- One `pnpm install`, one `pnpm check`.
- A change of an API answer and of the page that shows it is one commit, and the compiler finds what was forgotten.
- pnpm refuses packages that aren't declared, which npm let pass.
- npm no longer works here. A `package-lock.json` that is still in a folder has no meaning.

## Not chosen

- **Separate repositories**: every change of a rule would need three releases.
- **npm workspaces**: no catalog, and undeclared dependencies stay hidden.
