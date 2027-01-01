# Setup

## What you need

- Node.js 24.15 or newer
- pnpm 12 (`corepack enable` gets the right version)
- A Discord application for the controller, and one more for each music bot

FFmpeg comes with the installation. yt-dlp is downloaded when the first song needs it.

## 1. Install

```bash
pnpm install
cp .env.example .env
```

To look around first, run `pnpm sim`. It needs no settings and no Discord.

## 2. The controller

1. Create an application in the [Discord developer portal](https://discord.com/developers/applications).
2. Copy its bot token to `MAIN_CONTROLLER_TOKEN`. It needs no privileged intents.
3. Put your own Discord user ID in `OWNER_IDS`.
4. Make a key for `TOKEN_ENCRYPTION_KEY_V1`. The command is in the file. **Keep a copy of the key somewhere else:** without it, the saved bot tokens can't be read.

## 3. Signing in to the dashboard

On the page **OAuth2** of the same application:

1. Copy the client ID and the client secret to `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`.
2. Add the redirect `http://localhost:3001/api/v1/auth/callback`.

Version 2 had another address, `…/auth/discord/callback`. That one doesn't work any more.

## 4. Start

```bash
pnpm start
```

This builds what changed and starts the controller, the music bots, the API and the dashboard at <http://localhost:3001>.

| Command          | Starts                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `pnpm start`     | Everything                                                                                 |
| `pnpm start:bot` | Without API and dashboard                                                                  |
| `pnpm start:api` | Only API and dashboard. Music can't be controlled, because the bots aren't in this process |
| `pnpm dev`       | Controller and dashboard, restarting after changes                                         |
| `pnpm dev:web`   | Dashboard and website                                                                      |

## 5. The music bots

Each needs an application of its own. In the portal, on the page **Bot**, switch on **Message Content Intent** if people should be able to write `play` in the chat. Without it, slash commands and buttons still work.

Add the tokens in the dashboard under **Tokens**, or with `/system` in Discord. Names and pictures can be changed later without the portal.

## Making it public

Put a proxy that has HTTPS before it, such as Caddy or nginx, on the same computer:

```dotenv
NODE_ENV=production
API_PUBLIC_URL=https://music.example.com
API_TRUST_PROXY=1
```

Add `https://music.example.com/api/v1/auth/callback` as a redirect in the portal. The proxy must not buffer `/api/v1/events`, which is a stream.

Leave `API_HOST` as it is when the proxy is on the same computer. `0.0.0.0` is for containers.

## The website

```bash
SITE_URL=https://example.com PUBLIC_DASHBOARD_URL=https://music.example.com PUBLIC_CONTACT_URL=https://shop.example.com pnpm --filter @umc/landing build
```

`apps/landing/dist` can go to any host for static files. `PUBLIC_CONTACT_URL` is where people get a code. Without `PUBLIC_DASHBOARD_URL`, the website has no links to the dashboard.

When it's hosted straight from this folder, build it with `--outDir hosted` and serve `apps/landing/hosted`. `dist` is overwritten by each `pnpm check`.

## Updating

```bash
pnpm db:backup
git pull
pnpm install
pnpm start
```

New migrations run at the start. A backup is made before them as well.

### From version 2

- The database is moved to the new tables by itself. The old file stays in `database/backups`.
- These settings are no longer read: `API_JWT_SECRET`, `JWT_SECRET`, `API_JWT_*`, `DISCORD_CALLBACK_URL`, `API_AUTH_ALLOWED_RETURN_TO_ORIGINS`, `API_OWNER_IDS`, `API_FRONTEND_URL`, `API_DB_NAME`, `SQLITE_DB_*`, `VITE_API_BASE_URL`, `YT_API_KEY`.
- Everyone signs in to the dashboard again.
- Programs need new keys and the [new addresses](api.md).
