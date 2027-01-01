# Working on this project

For people and coding agents alike. How it works is in [docs](docs/README.md); this page has the rules for changing it.

## Commands

```bash
pnpm install
pnpm check        # format, unused code, lint, types, tests, builds. Run it before you are done
pnpm sim          # try everything without Discord
pnpm --filter @umc/player test
```

## Where things go

- `apps/` is started, `packages/` is shared. Imports only go along the arrows in the [architecture](docs/architecture.md).
- A rule goes into a service of `@umc/core`, never into a button, a route or a page.
- SQL is only in repositories and migrations. A migration that was released isn't changed; add the next number.
- A decision that others will wonder about gets a [record](docs/decisions/README.md).
- Versions of dependencies go into the catalog in `pnpm-workspace.yaml`.

## Access

- Each action of the controller says `access` and `on`. Each route has `@Allow(…)`. Never check rights by hand somewhere else.
- What is worth money (time, places, codes, tokens) is for system owners.
- An unknown ID and a foreign one get the same answer.

## Code

- `core`, `player`, `bot`, `simulator` and `brand` are JavaScript with JSDoc where a shape isn't obvious. `api`, `dashboard` and `landing` are strict TypeScript.
- After changing a signature in `core`, run `pnpm --filter @umc/core build`, which renews the types for the API.
- `logger`, never `console`, except in command-line scripts. No tokens, cookies or stream addresses in logs.
- Errors that people may read come from `errors.js` in the core. Everything else gets a general message.
- Comments say why, not what.

## Messages in Discord

- Built with [kit.js](packages/core/src/ui/kit.js), with Components V2. No embeds.
- Text from people or songs goes through `plain()`.
- Discord waits three seconds. Defer when something has to be looked up.
- One main button, the rest in a menu. Ask before anything that can't be undone.
- Texts of the music bots exist in English and Arabic, in [i18n.js](packages/player/src/bot/i18n.js).

## Pages

- Green comes from the logo; see the variables in the stylesheets. The hexagon is the only decoration. On the website it's a column: what can be pressed goes down, and each channel keeps its own colour.
- Plain words. A button says what it does, an error says what to do now.
- Everything works with the keyboard and at 320 pixels.
- The website only promises what exists. Its tests compare commands and effects with the bots.
- A new request of the dashboard also needs an answer in `apps/dashboard/demo/server.ts`, for the example on the website.

## Easy to break

- Each voice connection has the bot's ID as `group`. Without it, two bots in one server share a connection.
- Links from people go through `assertPublicUrl`, and yt-dlp runs without its generic mode.
- Work in `GuildPlayer` belongs to a `turn`. After each `await`, check that it's still the current one.
- The dashboard only listens to events while its tab is visible.

## Not wanted

- Committing `.env`, cookies, tokens or anything from `database/`.
- Artwork that isn't ours or freely licensed. List what you add in [third-party.md](docs/third-party.md).

## Git

- Small commits in the [conventional](https://www.conventionalcommits.org) form: `fix(player): …`. The scope is the folder.
- Tests, types and docs change together with the code.
