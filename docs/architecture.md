# Architecture

```mermaid
flowchart TD
  bot["apps/bot<br>controller, starts everything"] --> api["apps/api<br>HTTP, signing in, live events"]
  bot --> player["packages/player<br>music bots, engine, sources"]
  api --> core["packages/core<br>rules, database, security"]
  player --> core
  core --> brand["packages/brand<br>logo, colours, icons"]
  dashboard["apps/dashboard<br>React"] -. types .-> api
  landing["apps/landing<br>Astro"] --> brand
  landing -. builds the example .-> dashboard
  simulator["apps/simulator<br>a pretended Discord"] --> bot
```

Imports only go along the arrows. All in one process, except the dashboard in the browser and the website.

## Folders

|                                |                                                                    |
| ------------------------------ | ------------------------------------------------------------------ |
| `packages/core/src/services`   | The rules. One service for each concern                            |
| `packages/core/src/database`   | SQLite, migrations and repositories. SQL is only here              |
| `packages/core/src/ui/kit.js`  | Builds all Discord messages and dialogs                            |
| `packages/player/src/Fleet.js` | Keeps the right bots online                                        |
| `packages/player/src/bot`      | One music bot: commands, clicks, player message, languages         |
| `packages/player/src/engine`   | Queue, FFmpeg, voice connection                                    |
| `packages/player/src/sources`  | Finds songs and streams                                            |
| `apps/bot/src/areas`           | Commands, buttons and dialogs of the controller, by topic          |
| `apps/api/src/routes`          | The HTTP routes                                                    |
| `apps/api/src/contract.ts`     | The shapes of all answers, shared with the dashboard               |
| `apps/dashboard/demo`          | The example on the website: an invented system in place of the API |
| `database/`                    | Everything the system writes. Not in Git                           |

## From `/play` to sound

1. Discord sends the command to one bot. If it's busy in another channel, the fleet passes the request to a free one.
2. `commands.js` reads it, `actions.js` checks who may do it.
3. `Sources` turns the words or the link into songs.
4. `GuildPlayer` puts them in the queue. For the next song it asks `Sources` for an address.
5. `AudioOutput` starts FFmpeg with that address and gives the sound to the voice connection.
6. `Panel` shows the player message and keeps it current. An event tells open dashboards.

When everyone leaves the channel, the music waits. After three minutes the bot leaves, unless it has a permanent channel. The queue is saved every 30 seconds, so it goes on after a restart.

## From a click in the controller to the database

1. The ID of a button is `name:target:arguments`, for example `sub.freeze:sub-abc`.
2. The [router](../apps/bot/src/router.js) finds the action, loads the target and checks access.
3. The action calls a service of the core. The service checks the rules, writes and adds to the audit log.
4. The service tells the fleet, and the action shows the new state.

The API does the same with routes: its guard asks the same `AccessService`, and routes call the same services.

## Data

SQLite in `database/sqlite/main.db`. The main tables:

- `tokens`: Discord accounts in stock, encrypted
- `subscriptions`, `subscription_admins`: who has how many places, for which server and until when
- `bots`, `bot_profiles`: the places, which token sits in each, and how it looks
- `license_codes`, `license_usage`: codes and who used them
- `player_settings`, `player_sessions`, `favorites`, `play_history`: what the music bots remember
- `api_users`, `api_sessions`, `api_service_accounts`: who uses the API
- `audit_logs`, `log_channels`, `notifications`, `system_settings`
