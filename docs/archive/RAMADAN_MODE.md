# Ramadan Mode

When **Ramadan mode** is enabled, all music bots will only allow **Islamic content** (Quran recitation, nasheeds, Islamic lectures, prophet stories, du'a, etc.) and will **block music** and secular entertainment.

## How it works

- Every play request (search keywords or YouTube URL) is sent to an **AI classifier** (DeepSeek API).
- The AI decides whether the content is Islamic/religious (**allowed**) or music/entertainment (**not allowed**).
- If not allowed, the bot replies with a short reason and does not play anything.

## Configuration

### Enable / disable (all music bots)

- **With SQLite (recommended):** Use the admin command:
  - `/controller system ramadan enable: true` — enable
  - `/controller system ramadan enable: false` — disable
  - `/controller system ramadan` — show current status (no `enable` option)
- **Without SQLite:** Set in `src/config/config.js`:
  - `Config.FEATURES.RAMADAN_MODE_ENABLED = true` or `false`, then restart the app.

### Environment variables

| Variable | Description |
|----------|-------------|
| `DEEPSEEK_API_KEY` | **Required** for Ramadan mode. Your [DeepSeek](https://platform.deepseek.com/) API key. |
| `DEEPSEEK_API_BASE_URL` | Optional. Default: `https://api.deepseek.com`. Override for a proxy or custom endpoint. See [DeepSeek API docs](https://api-docs.deepseek.com/). |
| `RAMADAN_GUARD_MODEL` | Optional. Model used for classification. Default: `deepseek-chat`. You can use `deepseek-reasoner` for reasoning mode. |

If `DEEPSEEK_API_KEY` is not set, the guard will **deny** all requests and tell the user that the content check is not configured.

## System prompt

The AI is instructed via a **system prompt** that defines what is allowed and what is not. You can edit it here:

- **File:** `src/shared/services/RAMADAN_GUARD_SYSTEM_PROMPT.md`

It covers:

- **Allowed:** Quran (recitation, tafsir), prophet stories, Islamic lectures, nasheeds (vocal-only), adhan, du'a, Islamic education.
- **Not allowed:** Music, secular songs, entertainment, ambiguous URLs without clear Islamic context.

The prompt is loaded once and cached. Restart the application after changing it.

## Database

- When using SQLite, the setting is stored in the `config` table:
  - Key: `ramadan_mode_enabled`
  - Value: `true` or `false`
- Migration `005_ramadan_mode_config.sql` inserts the default (`false`).

## Live update

When you toggle Ramadan mode via `/controller system ramadan enable: true|false`, the new value is applied to **all running music bots** immediately; a restart is not required.
