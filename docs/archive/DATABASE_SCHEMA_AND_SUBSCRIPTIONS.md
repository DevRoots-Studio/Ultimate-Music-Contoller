# Database Schema & Subscriptions / Music Bots

This document describes the SQL database schema, how subscriptions and music bots are modeled, and where subscription/bot data is read and written.

---

## 1. SQL Database Schema

### Schema and migration locations

| Location | Purpose |
|----------|--------|
| `database/migrations/001_initial_schema.sql` | Core tables (subscriptions, bots, bot_profiles, tokens, license_codes, etc.) |
| `database/migrations/003_multi_guild_support.sql` | Adds `server_id` to `bots` |
| `database/migrations/004_audit_and_log_channels.sql` | `audit_logs`, `log_channel_settings` |
| `database/migrations/005_ramadan_mode_config.sql` | Config key `ramadan_mode_enabled` |
| `database/sqlite/main.db` | SQLite database file (created at runtime) |
| `src/shared/database/SQLiteService.js` | Runs migrations from `database/migrations/` and provides `run()`, `all()`, etc. |

### Tables and columns

#### From `001_initial_schema.sql`

| Table | Columns | Notes |
|-------|---------|--------|
| **migration_history** | `id`, `migration_name`, `executed_at` | Tracks applied migrations. |
| **subscriptions** | `id` (PK), `owner_id`, `server_id`, `max_bots`, `start_date`, `end_date`, `duration`, `status`, `prefix`, `created_at`, `updated_at` | Main subscription container. `status`: active, expired, suspended, pending. |
| **subscription_admins** | `subscription_id`, `user_id`, `added_at`, `added_by` | PK: (subscription_id, user_id). FK to subscriptions. |
| **bots** | `bot_id` (PK), `subscription_id`, `token_id`, `created_at`, `updated_at` | FK to subscriptions, optional FK to tokens. |
| **bot_profiles** | `bot_id` (PK), `name`, `avatar_url`, `banner_url`, `status_text`, `activity`, `perm_channel_id`, `temp_channel_id`, `control_panel_image_url`, `created_at`, `updated_at` | One row per bot; FK to bots. |
| **tokens** | `id`, `client_id`, `token`, `is_used`, `used_by_bot_id`, `added_at`, `added_by`, `notes`, `last_validated_at`, `is_valid` | Token pool; can be linked to a bot via `used_by_bot_id`. |
| **license_codes** | `code` (PK), `duration`, `max_uses`, `max_bots_per_use`, `used_count`, `note`, `status`, `created_at`, `created_by` | Redeemable codes. |
| **license_usage** | `id`, `code`, `user_id`, `subscription_id`, `redeemed_at` | Audit of redemptions; FK to subscriptions. |
| **config** | `key`, `value`, `updated_at` | Key-value system config. |
| **logs** | `id`, `timestamp`, `level`, `component`, `message`, `data` | Application logs. |

#### From `003_multi_guild_support.sql`

| Table | Change |
|-------|--------|
| **bots** | Added nullable `server_id` (TEXT). Populated from `subscriptions.server_id` during migration. |

#### From `004_audit_and_log_channels.sql`

| Table | Columns |
|-------|--------|
| **audit_logs** | `id`, `timestamp`, `category`, `user_id`, `guild_id`, `bot_id`, `action`, `details`, `status` |
| **log_channel_settings** | `category`, `channel_id`, `is_enabled` |

#### From `005_ramadan_mode_config.sql`

| Table | Change |
|-------|--------|
| **config** | Insert `ramadan_mode_enabled` (default `'false'`). |

---

## 2. Subscriptions vs Music Bots: Relationship

- **One subscription has many bots** (one-to-many).
- **Subscription** = container: owner, server, dates, `max_bots`, `prefix`, status.
- **Bots** = individual music bot instances; each row in `bots` has `subscription_id` → one subscription, many bots.
- Legacy JSON (`database/data/subscriptions.json`) used a **1:1** shape (one `botId` per subscription). The SQL schema and code support **1:many** (one subscription, multiple bots). Migration creates one bot per legacy subscription; new flows (e.g. redeem) can add more bots to a subscription up to `max_bots`.

Summary: **Subscription has many bots** (subscription 1:N bots).

---

## 3. Entity / Repository / Service Layer (subscription & bot data)

There are no separate “entity” or “repository” modules; managers and services use **SQLiteService** and **DatabaseService** directly.

### Subscription and bot lifecycle

| File | Role | Reads/writes |
|------|-----|--------------|
| **`src/MainController/managers/SubscriptionManager.js`** | Subscription CRUD and bot–subscription association | SQLite: `subscriptions`, `bots` (INSERT/UPDATE/DELETE/SELECT). Fallback: `DatabaseService.get/set("subscriptions", "list")`. |
| **`src/SubController/managers/BotManager.js`** | Music bot process lifecycle (start/stop/restart) | Uses SubscriptionManager / getActiveBots; passes subscription into MusicBot. Reads `DatabaseService.get("subscriptions", "botProfiles")` as fallback for profile. |
| **`src/MainController/managers/BotProfileManager.js`** | Bot profile (name, avatar, activity, channels, etc.) | SQLite: `bot_profiles` (SELECT/INSERT/UPDATE/DELETE). Fallback: `DatabaseService.get/set("subscriptions", "botProfiles")`. |

### Other services that touch subscription/bot or related tables

| File | Role | Subscription/bot-related usage |
|------|-----|--------------------------------|
| **`src/MainController/services/MigrationService.js`** | JSON → SQLite migration | Reads `subscriptions.list` and `subscriptions.botProfiles`; writes to `subscriptions`, `bots`, `bot_profiles`, `tokens`. |
| **`src/MainController/managers/LicenseManager.js`** | License codes and redemptions | Writes `license_codes`, `license_usage` (includes `subscription_id`). |
| **`src/MainController/managers/TokenManager.js`** | Token pool and assignment | SQLite: `tokens` (`used_by_bot_id`). Fallback: JSON tokens; TokenManager can update `bot_profiles` (e.g. bot_id) and `DatabaseService.set("subscriptions", "botProfiles")`. |
| **`src/MusicBot/MusicBot.js`** | Single music bot instance | Reads/writes `DatabaseService.get/set("subscriptions", "botProfiles")` for profile; gets subscription (including prefix) from config passed by BotManager. |
| **`src/MusicBot/Commands/play.js`** | Play command | Uses `bot.config.subscription?.ramadanModeEnabled`. |
| **`src/MusicBot/Commands/leave.js`, `come.js`** | Voice channel state | Read/update `DatabaseService.get/set("subscriptions", "botProfiles")` (e.g. temp channel). |

### Database layer (no domain entities; raw DB access)

| File | Role |
|------|-----|
| **`src/shared/database/SQLiteService.js`** | SQLite connection, runs migrations from `database/migrations/`, exposes `run()`, `all()`, `getTableSchema()`, etc. |
| **`src/shared/database/DatabaseService.js`** | JSON (st.db) over `database/data/*.json`; keys used for subscription/bot: `subscriptions` DB with keys `list` and `botProfiles`. |

---

## 4. References to “subscription” or “music bot” in the database layer

### In `database/` (schema and data)

- **`database/migrations/001_initial_schema.sql`** – Defines `subscriptions`, `subscription_admins`, `bots`, `bot_profiles` and FKs.
- **`database/migrations/003_multi_guild_support.sql`** – `bots.server_id` for multi-guild.
- **`database/data/subscriptions.json`** – Legacy store: `list` (array of subscription objects, each with `botId`), `botProfiles` (keyed by bot ID).

### In `src/` (database and manager usage)

- **SubscriptionManager.js** – All subscription and bot–subscription SQL and JSON fallback (`subscriptions` list, `bots` table).
- **BotProfileManager.js** – `bot_profiles` table and `subscriptions.botProfiles` JSON.
- **BotManager.js** – Starts music bots with subscription config; uses SubscriptionManager and (fallback) `subscriptions.botProfiles`.
- **MigrationService.js** – Migrates `subscriptions.list` and `subscriptions.botProfiles` into `subscriptions`, `bots`, `bot_profiles`, `tokens`.
- **SQLiteService.js** – Migration runner and generic SQL; no subscription/bot-specific logic.
- **DatabaseService.js** – Generic get/set; subscription data lives under DB name `subscriptions`, keys `list` and `botProfiles`.
- **LicenseManager.js** – `license_usage.subscription_id`.
- **TokenManager.js** – `tokens.used_by_bot_id` and optional `bot_profiles` / `botProfiles` updates.
- **MusicBot.js**, **play.js**, **leave.js**, **come.js** – Use subscription config (e.g. prefix, ramadan mode) and/or `botProfiles`.
- **redeemHandler.js**, **dashboardHandler.js**, **Admin controller** – Use SubscriptionManager, BotProfileManager, getActiveSubscriptions, list bots.

---

## Quick reference

| Concept | Location | Relationship |
|--------|----------|---------------|
| **Tables** | `database/migrations/001_initial_schema.sql` (+ 003, 004, 005) | subscriptions, bots, bot_profiles, tokens, license_*, config, logs, audit_logs, log_channel_settings, migration_history |
| **Subscription ↔ Bots** | `bots.subscription_id` → `subscriptions.id` | **One subscription has many bots** |
| **Subscription CRUD** | `SubscriptionManager.js` | SQLite + JSON fallback |
| **Bot profile CRUD** | `BotProfileManager.js` | SQLite `bot_profiles` + JSON `subscriptions.botProfiles` |
| **Bot runtime** | `BotManager.js` + `MusicBot.js` | Bots are started with subscription data from SubscriptionManager |
