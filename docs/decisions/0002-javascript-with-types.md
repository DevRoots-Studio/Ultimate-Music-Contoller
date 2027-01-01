# 0002: The bots stay JavaScript with JSDoc, the API and the web are TypeScript

Status: accepted
Date: 2026-12-31

## Why

The core, the controller and the player were about 24,000 lines of JavaScript, the API and the dashboard were TypeScript. The API calls the core, so it needs to know its types.

## Decision

`core`, `player`, `bot`, `simulator` and `brand` are plain JavaScript modules. Node runs them as they are, without a build. Where a shape isn't obvious, a JSDoc comment says it. `pnpm build` lets TypeScript write declarations from them to `packages/core/types`, and the API uses those.

`api`, `dashboard` and `landing` are strict TypeScript.

## What follows

- The API can't disagree with the core about its methods any more.
- The bots start without a build. The API needs one, so `pnpm start` builds first.
- Inside the JavaScript packages the compiler doesn't check. ESLint and the tests of the [simulator](0014-simulator.md) do that work.

## Not chosen

- **Everything in TypeScript**: right for the long run, but it would have doubled the size of a rewrite that already changed how everything works. A package can move on its own.
- **Handwritten declarations**: nobody notices when they stop being true.
