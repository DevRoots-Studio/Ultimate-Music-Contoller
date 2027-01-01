# Testing

```bash
pnpm check                          # format, unused code, lint, types, tests, builds
pnpm --filter @umc/simulator test   # one package
```

## The simulator

```bash
pnpm sim              # with example data
pnpm sim --empty      # one bot and nothing else
```

- <http://localhost:4777/sim> is a pretended Discord server. Choose who you are, join a voice channel, write commands and press buttons. The answers come from the real bots.
- <http://localhost:4777> is the real dashboard of the same system. Signing in needs no password.

It keeps its data in a temporary folder and never reads `.env`, so nothing here can touch real data or Discord.

## What is tested where

|                        |                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| `packages/core/test`   | The rules, with a database in memory                                                     |
| `packages/player/test` | Queue, FFmpeg, commands, reading of links                                                |
| `apps/simulator/test`  | The controller, music bots and API together, used by different people                    |
| `apps/api/test`        | Signing in, access, routes                                                               |
| `apps/dashboard/test`  | The calculations of the pages, and that the example on the website answers every request |
| `apps/landing/test`    | That the website only promises commands and effects that exist                           |

The simulator refuses messages that Discord would refuse: too long, too many parts, answered too late. The rules are in [payloadRules.js](../apps/simulator/src/sim/payloadRules.js).

## What only a real server shows

Try these before a release that touches them:

- Sound over Discord's voice servers
- Signing in with a real Discord account
- The components from December 2026, on a computer and on a phone
- Streams of YouTube and other sites
