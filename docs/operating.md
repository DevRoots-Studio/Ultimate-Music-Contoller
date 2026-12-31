# Running it

Nearly everything can be done in Discord (`/system`) and in the dashboard (**For system owners**). Both use the same rules.

## Selling a subscription

1. **Tokens**: have a free token for each bot. A message comes when fewer than three are left.
2. **Codes**: make one with the number of bots, the time and how often it can be used.
3. Send the code. The customer uses `/redeem` or the page **Redeem a code**, chooses a server and gets a link to invite each bot.

To give one away, use **New subscription** without a code.

## Who may do what

|                                                    | Admin | Owner | System owner |
| -------------------------------------------------- | ----- | ----- | ------------ |
| Start and stop bots, change their look             | Yes   | Yes   | Yes          |
| Admins, prefix, freeze, give the subscription away |       | Yes   | Yes          |
| Time, places, codes, tokens, accounts              |       |       | Yes          |

Who controls the _music_ is decided in the server: everyone in the voice channel, or only the DJ role once one is set in `/settings` of a music bot. Others can still add songs and vote to skip.

## The end of a subscription

The owner gets a message 7, 3 and 1 days before. After the end the bots stop, but keep everything. A new code brings them back.

## Backups

- One is made each day, before migrations and before a reset. They are in `database/backups`.
- `pnpm db:backup` makes one now, also while everything runs.
- `pnpm --filter @umc/core db:check` looks for damage.

To go back, stop everything, delete `main.db-wal` and `main.db-shm` in `database/sqlite`, copy the backup over `main.db` and start.

A backup has the bot tokens in encrypted form. Keep it apart from the key.

## When something fails

| What you see                                   | What to do                                                                                                  |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A bot is offline                               | It is tried again by itself. The dashboard shows the reason, for example a token that Discord refuses       |
| "Discord refused the token"                    | Reset the token in the developer portal and save the new one under **Tokens**                               |
| Discord blocked an account                     | **Setup → Change account** on the page of the bot. Look, settings and queue stay                            |
| A bot doesn't join                             | It needs the permissions _Connect_ and _Speak_ in that channel                                              |
| It ignores words in the chat                   | Switch on _Message Content Intent_, or use slash commands                                                   |
| Many songs are skipped                         | The site changed. yt-dlp is renewed daily; a restart looks at once. Some videos need `YOUTUBE_COOKIES_PATH` |
| Buttons look wrong or Discord refuses messages | Set `DISCORD_NEW_COMPONENTS=false` and restart                                                              |
| Sign-in says the redirect is wrong             | Compare it with [the setup](setup.md#3-signing-in-to-the-dashboard), letter by letter                       |

`LOG_LEVEL=debug` shows more. Tokens and keys are removed from the log.

## Keys

- **A bot token got out:** reset it in the developer portal, then save the new one under **Tokens**.
- **The encryption key got out:** add `TOKEN_ENCRYPTION_KEY_V2`, set `TOKEN_ENCRYPTION_CURRENT_VERSION=v2` and restart. All tokens are encrypted again. Reset the bot tokens too, if someone could have the database.
