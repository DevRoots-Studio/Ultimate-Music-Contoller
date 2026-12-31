# 0018: Dependencies are current, in one list, and at least a day old

Status: accepted
Date: 2027-01-01

## Why

Old versions collect security problems, and different versions of one package in a repository collect surprises. New versions can be broken or even malicious in their first hours.

## Decision

Every version is in the catalog of [pnpm-workspace.yaml](../../pnpm-workspace.yaml), and all of them were brought to the newest that fit together. pnpm refuses releases younger than a day, packages that want another Node version, and install scripts that aren't on the list.

Node.js 24 is the base, because it is the current version with long support. Its types stay on 24 as well. Only the website uses TypeScript 6.

## What follows

- `pnpm outdated -r` shows what is new, `pnpm audit` what is known to be unsafe.
- The audit still names `tar` 7. It unpacks the Opus library while installing and never runs with the bots. Its version 8 doesn't work with that installer; a test with a fresh download showed it.
- Overrides make some packages newer than their users ask for. Each has a comment that says when it can go.

## Not chosen

- **Fixed versions without updates**: safe on the first day only.
- **Another Opus library without an installer**: the pure JavaScript one needs more of the processor for each bot.
