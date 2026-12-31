<p align="center">
  <img src="packages/brand/assets/logo.svg" width="120" alt="" />
</p>

<h1 align="center">Ultimate Music Controller</h1>

<p align="center">Several music bots for one Discord server. Each voice channel plays its own songs.</p>

![The overview of the dashboard, with example data](apps/landing/src/assets/overview.png)

One controller runs a whole fleet of music bots, for one server or for many customers:

- **Music bots** that play from YouTube, Spotify, SoundCloud and many other sites, with search, queue, favourites, lyrics and effects. In English and Arabic, with slash commands, buttons or words in the chat. When one bot is busy, a free one comes.
- **Subscriptions** with codes, an end, reminders and one freeze. Customers name their bots and give them pictures.
- **A dashboard** where people control the music and their bots, and system owners see everything.
- **An API** for other programs, with signed requests.

## Try it without Discord

```bash
pnpm install
pnpm sim
```

Then open <http://localhost:4777/sim> for a pretended Discord server and <http://localhost:4777> for its dashboard. It needs Node.js 24.15 or newer.

## Run it

Copy `.env.example` to `.env`, fill in the first blocks and run `pnpm start`. The [setup](docs/setup.md) explains each step.

## What is in here

|                                    |                                       |
| ---------------------------------- | ------------------------------------- |
| [apps/bot](apps/bot)               | The controller. Starts everything     |
| [apps/api](apps/api)               | HTTP API, also delivers the dashboard |
| [apps/dashboard](apps/dashboard)   | The web dashboard                     |
| [apps/landing](apps/landing)       | The website                           |
| [apps/simulator](apps/simulator)   | A pretended Discord, to try and test  |
| [packages/core](packages/core)     | Rules, database, security             |
| [packages/player](packages/player) | Music bots and playback               |
| [packages/brand](packages/brand)   | Logo, colours, icons                  |

More in the [documentation](docs/README.md), with the [reasons behind the design](docs/decisions/README.md). If you change something, read [AGENTS.md](AGENTS.md) first.

Made by DevRoots. Not connected to Discord Inc.
