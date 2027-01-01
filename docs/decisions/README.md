# Decisions

Architecture decision records (ADRs): what was decided, and why, at the time. A record isn't rewritten later. When a decision changes, a new record replaces it and the old one says so.

To add one, copy [template.md](template.md) to the next number.

| #                                     | Decision                                            | Status   |
| ------------------------------------- | --------------------------------------------------- | -------- |
| [0001](0001-monorepo.md)              | A pnpm and Turborepo monorepo                       | Accepted |
| [0002](0002-javascript-with-types.md) | JavaScript for the bots, TypeScript for API and web | Accepted |
| [0003](0003-one-core.md)              | One core with all rules                             | Accepted |
| [0004](0004-schema-v2-only.md)        | Only version 2 of the database                      | Accepted |
| [0005](0005-places-and-tokens.md)     | A bot is a place, not a Discord account             | Accepted |
| [0006](0006-fleet.md)                 | All music bots in one process                       | Accepted |
| [0007](0007-own-engine.md)            | Our own playback engine                             | Accepted |
| [0008](0008-yt-dlp.md)                | yt-dlp opens the links                              | Accepted |
| [0009](0009-access.md)                | One place decides about access                      | Accepted |
| [0010](0010-discord-components.md)    | New Discord components, with a way back             | Accepted |
| [0011](0011-cookie-sessions.md)       | Cookies instead of JWT                              | Accepted |
| [0012](0012-signed-requests.md)       | Signed requests for programs                        | Accepted |
| [0013](0013-live-pages.md)            | Live pages with server-sent events                  | Accepted |
| [0014](0014-simulator.md)             | A simulator of Discord                              | Accepted |
| [0015](0015-brand.md)                 | Logo and icons from one source                      | Accepted |
| [0016](0016-api-serves-dashboard.md)  | The API delivers the dashboard                      | Accepted |
| [0017](0017-landing.md)               | A static website that makes its own sound           | Accepted |
| [0018](0018-dependencies.md)          | Current versions, in one list                       | Accepted |
| [0019](0019-live-example.md)          | The real dashboard as an example on the website     | Accepted |
