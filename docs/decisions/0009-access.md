# 0009: Access is decided in one place, before anything runs

Status: accepted
Date: 2027-01-01

## Why

Rights were checked in the code of each button and command. The ID of a button can be sent by anyone, so one forgotten check would let strangers control the bots of others.

## Decision

There are four levels: `none`, `admin` and `owner` of a subscription, and `system`. Only [AccessService](../../packages/core/src/services/AccessService.js) decides.

- In Discord, each action says `access` and what it belongs to (`on`). The [router](../../apps/bot/src/router.js) checks before the action runs, and refuses to start with an action that says nothing.
- In the API, each route has `@Allow(…)`. The [guard](../../apps/api/src/http/access.ts) refuses routes without it.
- Everything that is worth money (time, places, codes, tokens) needs `system`.
- An unknown ID gets the same refusal as a foreign one, so nobody can try IDs.

Rights over the music are a separate matter, because they belong to the Discord server: listening in the channel, and the DJ role.

## What follows

- A forgotten check is an error at the start or a refusal, never an open door.
- Tests try all actions of the controller as a stranger, and check that every route says who may use it.

## Not chosen

- **Freely composed roles**: nobody needed them, and each combination would have to be tested.
