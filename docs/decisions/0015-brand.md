# 0015: One drawing makes every size of the logo and icons

Status: accepted
Date: 2026-12-31

## Why

The project had no logo of its own, and the artwork in it wasn't ours.

## Decision

The logo is a hexagon with five sound bars, in the green of DevRoots. [mark.js](../../packages/brand/src/mark.js) has its geometry. A script draws all files from it: favicons, avatar, app icons. The dashboard and the website import the same shape.

The emojis of the bots are drawn from [Lucide](https://lucide.dev) icons in the brand colour and uploaded to the bot's own application at the first start.

## What follows

- A new colour or shape is one change and `pnpm --filter @umc/brand build:assets`.
- The other proposals are kept in `packages/brand/concepts`.
- Licences of what we use are in [the notices](../third-party.md).

## Not chosen

- **The earlier artwork**: it isn't ours to use.
