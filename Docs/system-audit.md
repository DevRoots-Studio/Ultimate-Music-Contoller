## 1. Overview

This document audits the current Music Bot SaaS implementation against the core architecture described in `ToDo.md`, covering stock/inventory, subscriptions, code system, client bot runtime, dashboard/Discord interface, notifications, and system hardening.

The system is built on **Node.js (ESM)** with **discord.js v14**, `commandkit` for slash commands, and **SQLite** via `better-sqlite3`, orchestrated by `index.js` and `src/MainController/MainController.js`. Data has been migrated (or is migrating) from legacy JSON files into normalized SQL tables under `database/migrations`, with managers and services in `src/MainController` and runtime logic in `src/SubController` and `src/MusicBot`.

At a high level, the current implementation already supports:

- A token stock pool for bot tokens (`tokens` table + `TokenManager`).
- A subscription model with multi-bot support, expiration worker, and license-based creation/extension (`subscriptions`, `SubscriptionManager`, `LicenseManager`).
- A code/license system for time-based subscription codes (`license_codes`, `license_usage`, `LicenseManager`, `/generate`, `/redeem`).
- A multi-bot runtime with per-bot profiles and live reload (`MusicBot`, `BotManager`, `BotProfileManager`).
- A Discord-based dashboard layer for clients and owners (`/dashboard`, `/controller`, `/tokens`, `/generate`, redeem flows).
- A centralized notification and audit system (`NotificationService`, `AuditManager`, `TokenStockService`).

However, there are gaps relative to the target TODO architecture—especially around explicit domain modeling (status fields, freeze/renew semantics), fully unified notification usage, and some missing admin/client flows. The following sections document current behavior, alignment, gaps, and recommended changes per domain.

## 2. Stock / Inventory Domain

### 2.1 Current implementation

- **Data model**
  - Tokens are stored primarily in the `tokens` table defined in `[database/migrations/001_initial_schema.sql](../database/migrations/001_initial_schema.sql)`, with fields such as:
    - `client_id`, `token`, `is_used`, `used_by_bot_id`, `is_valid`, `last_validated_at`, `notes`, timestamps.
  - Legacy tokens also exist in `[database/data/tokens.json](../database/data/tokens.json)` for migration and fallback.
  - Tokens are associated to bots indirectly via `used_by_bot_id` → `bots.id` → `subscriptions.id`, instead of a direct `subscription_id` on the token row.

- **Core services & managers**
  - `[src/MainController/managers/TokenManager.js](../src/MainController/managers/TokenManager.js)` encapsulates token CRUD and stock operations:
    - Adding a token to stock, fetching an available token, assigning/releasing tokens to/from bots, computing stock status, and migration helpers.
  - `[src/MainController/services/TokenStockService.js](../src/MainController/services/TokenStockService.js)` is a background health checker:
    - Periodically validates all `is_valid=1` tokens by logging in a short-lived Discord client.
    - Updates `is_valid` and `last_validated_at`, then recomputes stock status.
    - Notifies owners on low stock or widespread token problems using DMs (via owner IDs in config).

- **Discord commands & flows**
  - `[src/MainController/commands/Admin/tokens.js](../src/MainController/commands/Admin/tokens.js)` exposes a `/tokens` admin command (owner-only) with subcommands:
    - `add` – opens a modal to submit a Discord bot token; handled by `[src/MainController/events/interactionCreate/tokenHandler.js](../src/MainController/events/interactionCreate/tokenHandler.js)`, which validates the token via `TokenStockService.validateToken` then calls `TokenManager.addTokenToStock`.
    - `list` – lists tokens filtered by status (`all`, `available`, `used`, `invalid`) using direct SQL queries on `tokens`.
    - `stats` – shows aggregate stock stats from `TokenManager.getStockStatus()`.
    - `remove` – removes unused tokens.
    - `test` – triggers `TokenStockService.refreshTokens()` to revalidate the pool.

- **Broken token handling**
  - `TokenStockService.refreshTokens()` automatically marks invalid tokens as `is_valid = 0` and records validation time.
  - Low-stock and low-health situations trigger owner DMs through `TokenStockService.notifyOwners`, but disabling individual bot runtimes in response to a token going invalid is handled more indirectly:
    - Bots that cannot log in will fail to start or will error and be stopped by `SubController` / `BotManager` logic.
    - There is no single “auto-disable runtime on broken token” hook directly in `TokenStockService`.

### 2.2 Alignment with TODO

The TODO specifies a `bot token` model with:

- `id`
- `token`
- `status` (`available | assigned | broken | disabled`)
- `subscription_id` (nullable)

Alignment:

- **Token identity**: The `tokens` table has an implicit `id` primary key and a `token` field, matching the basic identity requirement.
- **Status**:
  - The current model uses a combination of flags:
    - `is_used` to indicate assignment to a bot.
    - `is_valid` to indicate token health.
    - `used_by_bot_id` to link to an active bot.
  - These can be mapped to the desired statuses but are not expressed as a single `status` enum:
    - `available` ≈ `is_used = 0 AND is_valid = 1`.
    - `assigned` ≈ `is_used = 1 AND is_valid = 1`.
    - `broken` ≈ `is_valid = 0` with recent failed validation.
    - `disabled` is not explicitly represented; closest is a token that is both invalid and unused, or manually removed.
- **Subscription linkage**:
  - Instead of a direct `subscription_id`, the system uses:
    - `tokens.used_by_bot_id` → `bots.subscription_id` → `subscriptions.id`.
  - Functionally this provides the same information, but requires a join chain and makes some queries more complex.
- **Commands**:
  - `!stock add` → `/tokens add` + `tokenHandler` (same concept: validate & add token as available).
  - `!stock check` → `/tokens list` + `/tokens stats` (status & summary).
  - `!stock refresh` → `/tokens test` + `TokenStockService.refreshTokens()` (revalidation pass).
  - Naming differs, but capabilities largely match.
- **Auto-handle broken tokens**:
  - Broken tokens are identified and marked (`is_valid = 0`) and owners are notified on low health.
  - There is no central, explicit flow that:
    - Deactivates specific bots whose token failed validation.
    - Directly updates subscription/bot status or runtime from the token health event.

### 2.3 Gaps & inconsistencies

- **Status modeling**
  - Status is represented by multiple booleans and foreign keys instead of a single, explicit status enum.
  - There is no first-class `disabled` state distinct from “broken but still attached to a bot” or “removed from stock”.

- **Subscription association**
  - Tokens do not store `subscription_id` directly, requiring multi-table joins for some domain queries and audits.
  - This also makes it harder to express subscription-scoped stock views (e.g., “all tokens used by this subscription”) purely from the token perspective.

- **Broken token impact on runtime**
  - While invalid tokens are identified and logged, there is no unified policy linking token failure to:
    - Automatically stopping or pausing the affected `MusicBot` instance.
    - Updating subscription/bot state to reflect unusable capacity.
    - Sending structured notifications through `NotificationService` about specific bots being affected, beyond generic low-stock/health messages.

- **Command surface differences**
  - Admin flows are slash-command based (`/tokens`) rather than the `!stock` naming in the TODO, which is acceptable but should be standardized in documentation.
  - There is no simple “stock check” command specifically oriented around “available vs assigned vs broken vs disabled” in the exact vocabulary of the TODO; `/tokens list` and `/tokens stats` cover most of this, but with different wording and grouping.

### 2.4 Recommended changes

- **Normalize token status**
  - Introduce a `status` enum column on `tokens` (e.g., `available`, `assigned`, `broken`, `disabled`) and migrate existing booleans into the new representation.
  - Keep `is_used`/`is_valid` as derived or deprecated fields until migration is complete, then remove or treat them as implementation details.

- **Add optional `subscription_id` on tokens**
  - Add a nullable `subscription_id` column on `tokens` that:
    - Is set when a token is assigned to a bot that belongs to a subscription.
    - Is cleared when the bot is removed or subscription is deleted.
  - Keep `used_by_bot_id` for precise bot linkage, but let `subscription_id` support subscription-scoped queries, audits, and dashboard views.

- **Tighten integration with runtime for broken tokens**
  - When `TokenStockService.refreshTokens()` marks a token as `broken`:
    - Resolve any `bots` that currently use it, and:
      - Gracefully stop the corresponding `MusicBot` instances via `SubController` / `BotManager`.
      - Mark affected bots as `disabled` or similar in the `bots` table.
    - Trigger structured notifications:
      - Owner-facing via `NotificationService` (e.g., “Bot X on server Y was stopped due to token failure”).
      - Admin-facing via `AuditManager`/`logToDiscord`.

- **Align command semantics with stock flows**
  - Ensure `/tokens` subcommands cover all flows implied by `!stock add`, `!stock check`, `!stock refresh`:
    - Clear user-facing docs/descriptions using the same vocabulary: available/assigned/broken/disabled.
    - Optionally add a dedicated `/stock check` alias that wraps `/tokens list` + `/tokens stats` for consistency with the TODO language.

- **Close the loop on low-stock alerts**
  - Extend `TokenStockService.notifyOwners` to include:
    - Current counts of `available` tokens.
    - A link or guidance to `/tokens add` to replenish stock.
  - Log low-stock/health events through `AuditManager` with a dedicated category so they appear in audit logs and log channels.

## 3. Subscription Domain

### 3.1 Current implementation

- **Data model**
  - The `subscriptions` table (see `[database/migrations/001_initial_schema.sql](../database/migrations/001_initial_schema.sql)` and `[Docs/DATABASE_SCHEMA_AND_SUBSCRIPTIONS.md](../Docs/DATABASE_SCHEMA_AND_SUBSCRIPTIONS.md)`) defines:
    - `id` (text, PK, `sub_<timestamp>_<ownerId>`), `owner_id`, `server_id`,
    - `max_bots`, `start_date`, `end_date`, `duration`,
    - `status` (`active`, `expired`, `suspended`, `pending`),
    - `prefix`, `created_at`, `updated_at`.
  - Related tables:
    - `subscription_admins(subscription_id, user_id, added_at, added_by)` – delegates who can help manage the subscription.
    - `bots(bot_id, subscription_id, token_id, server_id, created_at, updated_at)` – individual music bots linked to a subscription.
    - `bot_profiles` – per-bot configuration (visuals, channels, panel image, etc.).
    - `license_codes` / `license_usage` – code system used to create/extend subscriptions.

- **Subscription manager / lifecycle**
  - `[src/MainController/managers/SubscriptionManager.js](../src/MainController/managers/SubscriptionManager.js)` is the main domain service:
    - `createSubscriptionContainer(ownerId, serverId, duration, maxBots, prefix)`:
      - Inserts a new row into `subscriptions` using `SUBSCRIPTION_STATUS.ACTIVE`.
      - Logs audit entries via `auditManager.log` with `category: "high"` and `category: "uses"`.
    - `getSubscription(idOrBotId)`:
      - Fetches by subscription `id` or by `bot_id` through the `bots` table, attaches the list of bots, and normalizes property names.
    - `getServerSubscriptions`, `getUserSubscriptions`:
      - List subscriptions per server or owner, including attached bots.
    - `addBotToSubscription(subscriptionId, botId, serverId?)`:
      - Enforces `max_bots` limit and ensures a bot cannot belong to multiple subscriptions.
      - Upserts into `bots` with optional `server_id`.
    - `removeBotFromSubscription(botId)`:
      - Deletes the `bots` row for that bot.
    - `deleteSubscription(idOrBotId)`:
      - Deletes associated `bots` and the `subscriptions` row.
      - Notifies the owner about each bot removal via `notificationService.notifyBotRemoved`.
    - `checkSubscription(idOrBotId)`:
      - Returns `{ valid: boolean, reason, subscription }` based on `SUBSCRIPTION_STATUS` and `isExpired(endDate)`.
    - `extendSubscription(idOrBotId, additionalDuration)`:
      - Extends `end_date` by the given duration and sets `status` back to `active` both in SQL and JSON fallback.
    - `updateSubscriptionPrefix(subscriptionId, prefix)`:
      - Updates the shared command prefix and live-updates in-memory `MusicBot` configs for all bots in the subscription.

- **Expiration worker and monitoring**
  - The manager starts a background monitor in `initialize()`:
    - `startMonitoring()`:
      - Sets an hourly `setInterval` to:
        - `_checkExpiredSubscriptions()` – identifies expired subscriptions (`status = expired` or `end_date <= now`) and:
          - Calls `expireSubscription(sub.id)`:
            - Sets `status = expired` and updates the JSON fallback.
            - Stops all bots in the subscription via `subControllerManager.stopBotInServer`.
          - Sends `notificationService.notifySubscriptionExpired` for the subscription owner (per first bot or legacy `botId`).
        - `_sendExpirationWarnings()` – finds subscriptions expiring within 7 days via `getExpiringSubscriptions(7)` and:
          - For each bot in the subscription, calls `notificationService.notifySubscriptionExpiring` with human-readable `timeLeft`.

- **Discord-facing flows**
  - Subscription containers are typically created and extended via the code system (see `/redeem` flows):
    - When redeeming a code to create bots, the redeem handler:
      - Calls `createSubscriptionContainer`, then:
        - Allocates bots from stock (`TokenManager`), attaches them via `addBotToSubscription`, initializes profiles, and starts runtimes.
      - On extension flows, it uses `extendSubscription` to push out `end_date` and keep status active.
  - Client and admin views of subscriptions and bots are exposed via:
    - `/dashboard` and `dashboardHandler` – show the caller their bots and allow control.
    - `/controller` – admin command that lists bots and subscriptions across servers, including expiry times.

### 3.2 Alignment with TODO

The TODO specifies a subscription model with:

- `id`
- `user_id`
- `server_id`
- `bot_count`
- `status` (`active | frozen | expired | cancelled`)
- `expires_at`
- `freeze_used` (boolean)
- `freeze_started_at` (nullable)

Alignment:

- **Identity and ownership**
  - `id`, `owner_id`, and `server_id` are present and mapped cleanly to the desired `id`, `user_id`, `server_id`.
  - Owner and server indexes exist for efficient lookup.

- **Bot count**
  - The current schema uses:
    - `max_bots` on `subscriptions` as the configured capacity.
    - Actual bot count is derived from `COUNT(bots WHERE subscription_id = ...)`.
  - This effectively models `bot_count` as “current bots” vs. `max_bots` as the hard cap, but `bot_count` is not stored explicitly.

- **Status and expiry**
  - `status` is constrained to `active`, `expired`, `suspended`, `pending` (via `SUBSCRIPTION_STATUS`).
  - Expiry is modeled via `end_date` (ISO text), with helpers:
    - `isExpired`, `formatTimeRemaining`, `calculateEndDate` from `helpers.js`.
  - The expiration worker:
    - Automatically marks subscriptions as expired and stops bots (matching “auto-expire” + “auto-disable bots”).
  - There is **no** explicit `cancelled` status, but:
    - `deleteSubscription` acts as a hard delete, rather than a soft cancel.
    - `suspended` could be treated as a “frozen/blocked” state in practice, though used only by `checkSubscription` logic.

- **Freeze system**
  - There is no dedicated freeze system in the schema:
    - No `freeze_used` or `freeze_started_at` columns.
    - No logic to pause timers or resume later.
  - The only time/clock manipulation is:
    - Setting `status = suspended` (if used by other flows).
    - Extending `end_date` (renewals) via `extendSubscription`.

- **Renew logic**
  - Renewals are implemented by `extendSubscription(idOrBotId, additionalDuration)`:
    - Uses the current `end_date` as the baseline, then calculates a new `end_date` via `calculateEndDate`.
    - Ensures that adding duration is linear and monotonic.
  - There is no explicit concurrency protection (e.g., locks) inside `extendSubscription`, but:
    - SQLite writes are single-threaded in-process.
    - Still, concurrent redeem actions could theoretically race and overwrite each other.

- **Audit logging**
  - Subscription-related actions are logged through `AuditManager` and notification events:
    - `createSubscriptionContainer` logs `Subscription Container Created` and `New Subscription Use` with details.
    - Redeem flows log license use and subscription creation/extension (categories `code_generates`, `uses`, `redeems`, etc.).
    - Expiration warnings and expiration events generate notifications and may be logged via `NotificationService.logToDiscord` depending on category configuration.
  - There is **no single, dedicated “subscription audit log” view**, but the pieces exist via `audit_logs` and log channels.

### 3.3 Lifecycle features (give/remove/check, expire, freeze, renew)

- **Give / create**
  - Implemented via `createSubscriptionContainer` and redeem flows:
    - License-based “give” flow:
      - Validate license via `LicenseManager`.
      - Create subscription container.
      - Allocate bots from stock and attach them to the subscription.
      - Start bots and send owner DMs.
    - Audit logs track these events and provide a history of “gives”.

- **Remove**
  - Implemented via `deleteSubscription(idOrBotId)` and `removeBotFromSubscription(botId)`:
    - Deleting a subscription removes all associated bots and JSON entries, and notifies the owner of bot removal.
    - Removing a single bot detaches it from the subscription but does not automatically reclaim its token (handled elsewhere by `TokenManager`).

- **Check**
  - Implemented via `checkSubscription(idOrBotId)`:
    - Returns validity and reason:
      - `no_subscription`, `suspended`, `expired`, or `valid`.
    - Used by runtime or command flows to enforce access control and show user-facing messages.

- **Expire**
  - Implemented by:
    - `getExpiredSubscriptions()` + `expireSubscription()` invoked from `_checkExpiredSubscriptions()` in the background worker.
    - Expiration:
      - Sets `status = expired`.
      - Stops all bots in that subscription.
      - Notifies owner via `notifySubscriptionExpired`.

- **Freeze**
  - Not implemented as a first-class concept:
    - No explicit freeze endpoint or command.
    - No `freeze_used` or `freeze_started_at` persisted in the database.
    - No logic to pause the subscription timer and then resume.
  - `SUSPENDED` status exists and is respected in `checkSubscription`, but:
    - There is no defined flow for how/when a subscription becomes suspended, or how that interacts with `end_date`.

- **Renew**
  - Implemented by `extendSubscription` and used by redeem flows:
    - Extending uses `end_date` as baseline to avoid truncation.
    - Status is reset to `active`.
  - There is no explicit serialization of operations; concurrent renewals could produce last-write-wins behavior, but the calculations are internally consistent and based on the current `end_date`.

### 3.4 Edge cases & invariants

- **Bot limit enforcement**
  - `addBotToSubscription` enforces `max_bots` limit and prevents a bot from joining multiple subscriptions.
  - Invariants:
    - For any subscription, `COUNT(bots WHERE subscription_id = sub.id) <= max_bots`.
    - A bot can be associated with at most one subscription.

- **Expiration vs. runtime**
  - When a subscription expires:
    - All bots are proactively stopped.
    - Subsequent checks via `checkSubscription` will indicate `expired`.
  - There is no partial/soft state where bots keep running after `end_date`—the worker closes the loop.

- **Deletion vs. audit**
  - `deleteSubscription` hard-deletes the subscription row and bots, which can make long-term audit trail reconstruction harder (beyond what `audit_logs` and `license_usage` provide).
  - There is no explicit `cancelled` status that preserves history while stopping service.

- **Freeze-like behaviors**
  - Because freeze is not implemented, edge cases like:
    - “User freezes, then code renew runs at the same time” do not exist yet.
  - `SUSPENDED` is only used in `checkSubscription` to deny access; how it is set/unset is not standardized.

### 3.5 Recommended changes

- **Extend the subscription schema for freeze & cancel**
  - Add columns:
    - `freeze_used` (boolean, default `0`).
    - `freeze_started_at` (nullable timestamp).
    - Optional `cancelled_at` and/or `cancel_reason` if we want a soft-cancel state.
  - Extend `SUBSCRIPTION_STATUS` and `subscriptions.status` to include `cancelled` (or unify `suspended`/`cancelled` semantics).

- **Implement a single-use freeze system**
  - Add public flows (Discord command and future API endpoint) for:
    - `freeze`:
      - Preconditions: subscription is `active`, `freeze_used = 0`.
      - Behavior: set `status = suspended`, record `freeze_started_at`, stop all bots, and DM the owner.
    - `unfreeze`:
      - Behavior: calculate elapsed freeze duration and extend `end_date` by that amount, set `status = active`, set `freeze_used = 1`, clear `freeze_started_at`, and restart bots if appropriate.
  - Ensure all changes are logged through `AuditManager` and surfaced via `NotificationService` (expiring soon vs frozen vs resumed).

- **Clarify renewal semantics and concurrency**
  - Keep `extendSubscription` as the single entry point for renewals.
  - Consider adding a simple mutex/lock or idempotency key at the application layer around redeem flows for the same subscription + code:
    - E.g., guard `validateAndUseLicense + extendSubscription` as a single critical section.
  - Log all renewals in `audit_logs` with before/after `end_date` and source (which code, which admin/user).

- **Strengthen auditability and “cancel” semantics**
  - Introduce a soft-cancel flow:
    - Instead of deleting subscriptions outright in `deleteSubscription`, optionally:
      - Set `status = cancelled`, stop bots, and keep the row for history.
      - Only hard-delete for admin cleanup tasks.
  - Ensure `deleteSubscription` and any new `cancelSubscription`/`terminateSubscription` action:
    - Always log to `audit_logs`.
    - Trigger `notifyBotRemoved` and a subscription-level notification summarizing what happened.

- **Expose subscription lifecycle commands clearly**
  - In the Discord surface (and later API), make the lifecycle operations explicit:
    - Give/create (via redeem + admin tools).
    - Remove/cancel.
    - Check/status (what the TODO calls `!sub-check`).
    - Freeze/unfreeze (new).
    - Renew (via codes and possibly direct admin tools).
  - Map existing flows (`/redeem`, `/dashboard`, `/controller`) onto this vocabulary in docs and UI to match the TODO pattern language.

## 4. Code System Domain

### 4.1 Current implementation

- **Data model**
  - The code system is modeled as license codes in the `license_codes` and `license_usage` tables (see `[database/migrations/001_initial_schema.sql](../database/migrations/001_initial_schema.sql)` and `[Docs/DATABASE_SCHEMA_AND_SUBSCRIPTIONS.md](../Docs/DATABASE_SCHEMA_AND_SUBSCRIPTIONS.md)`):
    - `license_codes`:
      - `code` (PK),
      - `duration` (e.g. `"1mo"`, `"1y"`),
      - `max_uses`,
      - `max_bots_per_use`,
      - `used_count`,
      - `note`,
      - `status` (`active`, `used`, `expired`, `disabled`),
      - `created_at`,
      - `created_by`.
    - `license_usage`:
      - `id`,
      - `code`,
      - `user_id`,
      - `subscription_id`,
      - `redeemed_at`.
  - Legacy JSON backup exists in `[database/data/codes.json](../database/data/codes.json)` via `DatabaseService`.

- **Manager / service layer**
  - `[src/MainController/managers/LicenseManager.js](../src/MainController/managers/LicenseManager.js)` owns almost all code-system behavior:
    - `createLicense(duration, maxUses, note, createdBy, maxBotsPerUse)`:
      - Validates the duration string, generates a code, inserts it into `license_codes`, logs an audit (`code_generates`), and mirrors to JSON.
    - `validateLicense(code, userId)`:
      - Fetches the license, checks:
        - Not disabled, not expired, `used_count < max_uses`, and that the user has not used it before (`license_usage` check).
      - Returns `{ valid, duration, maxBots, code }` for read-only validation.
    - `validateAndUseLicense(code, userId, subscriptionId?)`:
      - Repeats the validation rules, then increments `used_count` and updates `status` (`used` vs `active`) atomically in SQL.
      - If `subscriptionId` is provided, inserts a row into `license_usage` with the subscription reference.
    - `revertLicenseUsage(code, userId)`:
      - Decrements `used_count` (to a minimum of 0), resets `status` to `active`, and deletes the matching `license_usage` row.
    - `getAllLicenses`, `deleteLicense`, `disableLicense`, `getStatistics` for admin views and management.

- **Discord commands / flows**
  - `[src/MainController/commands/Admin/generate.js](../src/MainController/commands/Admin/generate.js)`:
    - `/generate` (Owner-only) creates a license:
      - Parameters: `duration`, optional `uses`, optional `note`.
      - Calls `LicenseManager.createLicense`, then replies with the code, duration, uses, and note.
  - `[src/MainController/commands/License/redeem.js](../src/MainController/commands/License/redeem.js)`:
    - `/redeem`:
      - Takes a `code`, fetches all licenses via `getAllLicenses`, finds the code, and checks:
        - `status === "active"` and `usedCount < maxUses` (or corresponding SQLite fields).
      - Builds a rich ComponentsV2 container summarizing:
        - `duration`, `maxBotsPerUse`, remaining uses, note.
      - Presents two options via buttons:
        - `redeem_extend_<code>` (“Extend Subscription”).
        - `redeem_create_<code>` (“Create New Bot”).
  - `[src/MainController/events/interactionCreate/redeemHandler.js](../src/MainController/events/interactionCreate/redeemHandler.js)`:
    - Handles the button and follow-up interactions:
      - `redeem_create_<code>`:
        - Validates the license (without consuming) via `validateLicense`.
        - Ensures at least one token is available in stock.
        - Shows a modal (`modal_stock_redeem_create_<code>`) for `serverId`, `botQuantity`, `ownerId`.
      - `modal_stock_redeem_create_<code>`:
        - Re-validates the license and enforces:
          - `botQuantity <= licenseResult.maxBots` and `botQuantity > 0`.
        - Checks stock status via `tokenManager.getStockStatus()`:
          - If `stockStatus.available < botQuantity`, throws a clear error describing how many bots are available vs requested (this directly addresses the “5 requested but only 3 in stock” edge case: the flow **fails fast** and does not consume the license).
        - Consumes the license via `validateAndUseLicense(code, ownerId)`.
        - Creates a subscription container for the owner and server with `max_bots = botQuantity`.
        - In a loop up to `botQuantity`:
          - Fetches an available token, associates it with a bot, updates profile, starts the runtime, and logs token usage.
        - Sends a success container summarizing assigned bots, owner, duration, and server.
        - Sends a DM via `NotificationService.notifyBotCreated` and logs via `AuditManager`.
        - If any error occurs:
          - Rolls back in three steps:
            - Stops bots and releases tokens.
            - Deletes the subscription container.
            - Reverts license usage (so `used_count` and `license_usage` are consistent).
          - Logs an audit entry for the failed activation (status `failed`) and informs the user.
      - `redeem_extend_<code>`:
        - Loads the user’s subscriptions, displays a select menu.
      - `select_redeem_extend_<code>`:
        - On selection:
          - Fetches the license via `getAllLicenses`.
          - Looks up the target subscription.
          - Consumes the license via `validateAndUseLicense(code, userId, sub.id)`.
          - Calls `extendSubscription(sub.id, duration)` to push out `end_date`.
          - If the license’s `max_bots_per_use` is greater than the current `max_bots`, updates `subscriptions.max_bots` accordingly.
          - Responds with a success container summarizing the extension and new bot limit.

### 4.2 Alignment with TODO

The TODO specifies a code model and API surface:

- Model fields:
  - `code`
  - `uses`
  - `used_count`
  - `time_extension`
  - `created_by`
- Commands:
  - `/generate-code`
  - `/show-codes`
  - `/delete-code`
- Centralized validation:
  - Validate remaining uses.
  - Increment safely (atomic).
  - Extend subscription.
  - Log usage.

Alignment:

- **Model**
  - `license_codes` matches the target model closely:
    - `code` → `code`.
    - `max_uses` + `used_count` collectively represent `uses` and `used_count`.
    - `duration` is the time extension unit used by subscriptions when redeemed.
    - `created_by` is stored explicitly.
  - `license_usage` provides an explicit audit trail mapping each redemption to a user and subscription.

- **Commands / endpoints**
  - `/generate-code`:
    - Implemented as `/generate` (Owner-only) and maps directly to the intent of creating codes.
  - `/show-codes`:
    - Not implemented as a dedicated command, but:
      - `LicenseManager.getAllLicenses()` provides the data needed for such a view, and admin commands such as `/controller` could be extended to show this.
  - `/delete-code`:
    - The deletion behavior exists via `deleteLicense(code)` and `disableLicense(code)`, but no public slash commands currently expose them.

- **Centralized validation & redemption**
  - Validation logic is centralized in `LicenseManager.validateLicense` and `LicenseManager.validateAndUseLicense`:
    - Remaining-uses and per-user constraints are enforced in one place.
    - `validateAndUseLicense` is the single authority for incrementing `used_count` and marking codes as `used` vs `active`.
  - Subscription extension and creation logic are centralized in `redeemHandler` flows:
    - Creation path orchestrates: license consumption → subscription creation → stock allocation → runtime startup → notifications → audits.
    - Extension path orchestrates: license consumption → `extendSubscription` → optional `max_bots` increase → notification (implicitly via Discord reply, and can be wired into `NotificationService` more fully).

- **Logging**
  - Code generation, redemption, and failures are logged:
    - `createLicense` logs category `code_generates`.
    - Redeem flows log `redeems` and token usage under `tokens`.
    - `license_usage` acts as a structured, queryable log of which subscription used which code.

### 4.3 Edge cases (e.g., low stock, concurrency)

- **Low stock during multi-bot redemption**
  - Before consuming the license, the modal handler checks:
    - `stockStatus.available < botQuantity` and fails with a clear error if insufficient stock.
  - This means:
    - For a user allowed to redeem up to 5 bots but only 3 are in stock:
      - The system will **reject** the redemption before consuming the license, with a message indicating the exact stock shortfall.
      - There is currently **no partial fulfillment** behavior; it enforces all-or-nothing.
  - Additionally, inside the allocation loop:
    - Each iteration retrieves a fresh available token.
    - If a token unexpectedly cannot be fetched (after the pre-check), it throws and triggers the full rollback path.

- **Concurrency and usage counting**
  - `validateAndUseLicense` updates `used_count` and `status` in a single SQL statement per invocation, so each redemption is atomic at the database level.
  - However, the flow as a whole (`validateLicense` → UI → `validateAndUseLicense` → subscription ops) spans multiple user interactions:
    - Two users could see the same remaining uses in `/redeem` and attempt to redeem simultaneously.
    - The first to hit `validateAndUseLicense` will succeed; the second will receive a “usage limit reached” or “already used” error.
  - This behavior is acceptable for most SaaS scenarios, but:
    - There is no higher-level “reservation” concept holding a code for a user between `/redeem` and final confirmation.

- **Rollback and consistency**
  - In the create-subscription flow, if any part of allocation, profile setup, or runtime startup fails:
    - All side effects are rolled back:
      - Bots are stopped.
      - Tokens are released.
      - Subscription container is deleted.
      - License usage is reverted (so `used_count` and `license_usage` remain correct).
  - This ensures consistent state across stock, subscriptions, and codes even under partial failure.

### 4.4 Gaps & inconsistencies

- **Command surface**
  - There is no dedicated `show-codes` or `delete-code` command:
    - Admins must manage codes through internal tools or by adding new commands.
  - `/generate` is implemented but not clearly documented as the code management entrypoint in the same vocabulary as the TODO.

- **Limited user-accessible history**
  - While `license_usage` and `audit_logs` store redemption history, there is no user-facing way to:
    - See which codes they have redeemed.
    - Inspect how their subscriptions were extended over time via codes.

- **Notification integration**
  - Code-related events (generation, redemption, exhaustion, deletion) are not fully surfaced via `NotificationService`:
    - DMs are sent only in certain flows (e.g. bot created).
    - There is no explicit notification when a code becomes fully used or is disabled.

- **No fine-grained “time_extension” field**
  - The system uses `duration` (string) and `calculateEndDate` to derive new `end_date` values.
  - There is no separate numeric “time_extension” column in `license_usage` to capture exactly how much time was added for each redemption; this makes some analytics more complex.

### 4.5 Recommended changes

- **Align commands with TODO vocabulary**
  - Keep `/generate` but add:
    - `/show-codes` for owners/admins:
      - Uses `getAllLicenses()` to list codes, with filters by `status`, `creator`, or date.
    - `/delete-code` or `/disable-code`:
      - Wraps `deleteLicense` and/or `disableLicense`.
  - Document these commands as the canonical code management surface in the README and future dashboard.

- **Enhance user-facing visibility and history**
  - Add a `/my-codes` or `/redeem-history` command for users:
    - Queries `license_usage` by `user_id`.
    - Shows which subscriptions they affected and when.
  - Add admin views that correlate `license_usage` with `subscriptions` and `bots` for support and debugging.

- **Tighten notification integration**
  - Extend `NotificationService` and `AuditManager` usage for the code domain:
    - Notify creators when a code is fully used or disabled.
    - Optionally notify users when a redemption fails due to stock or limit issues with a clearer, templated DM.
    - Ensure all code generation, redemption, and rollback events are tagged with consistent categories, so they appear in log channels.

- **Optionally enrich analytics fields**
  - Consider adding:
    - A numeric `time_extension_minutes` (or similar) field on `license_usage` to capture the effective extension applied on each redemption, in addition to the `duration` string.
    - This is not required for correctness but would improve reporting and billing analytics.

Overall, the existing code system already meets the **functional** requirements of the TODO—centralized validation, atomic increments, subscription extension, and logging—while missing only some surface-level commands (`show-codes`, `delete-code`) and richer analytics/notifications.

## 5. Client Bot Runtime

### 5.1 Current implementation

- **Runtime instances**
  - Each bot runtime is an instance of `[src/MusicBot/MusicBot.js](../src/MusicBot/MusicBot.js)` created and managed by `[src/SubController/managers/BotManager.js](../src/SubController/managers/BotManager.js)`:
    - `MusicBot` is constructed with a `config` object:
      - `{ botId, token, serverId, ownerId, profile, subscription, manager }`.
    - `BotManager.startBot(botId, serverId, subscription)`:
      - Resolves `serverId` from the `subscription` if needed.
      - Injects `ramadanModeEnabled` into the subscription at startup.
      - Gets the token via `TokenManager` and profile via `BotProfileManager`.
      - Creates and starts a `MusicBot` instance and stores it in `this.bots`.

- **Configuration storage**
  - **Per-bot profile**:
    - Persisted in `bot_profiles` (`perm_channel_id`, `temp_channel_id`, `name`, `avatar_url`, `banner_url`, `status_text`, `activity`, `control_panel_image_url`, timestamps).
    - Managed via `[src/MainController/managers/BotProfileManager.js](../src/MainController/managers/BotProfileManager.js)`, which:
      - `getBotProfile(botId)` – returns a normalized object for the bot, falling back to JSON `subscriptions.botProfiles` if SQL is not initialized.
      - `updateBotProfile(botId, profileData)` – upserts into `bot_profiles` and mirrors to JSON, then calls `sendProfileUpdate` to the `SubController`.
      - Helper methods (`updateBotName`, `updatePermChannel`, etc.) wrap `updateBotProfile`.
  - **Per-subscription shared config**:
    - `subscriptions.prefix` (prefix shared across all bots in a subscription).
    - `SubscriptionManager.updateSubscriptionPrefix` updates the DB and JSON, and then live-updates in-memory `MusicBot.config.subscription.prefix` for all bots in the subscription.
  - **Global/shared flags**:
    - `ramadan_mode_enabled` in `config` table (toggled via `/controller system ramadan`):
      - Read by both `SubscriptionManager` and `BotManager` to inject `ramadanModeEnabled` into bot configs.

- **Runtime reload behavior**
  - Profile changes:
    - Dashboard flows (`dashboardHandler`) call `BotProfileManager` methods; these:
      - Persist to DB and JSON.
      - Send a profile update message to `SubControllerManager`, which ensures the running `MusicBot` updates its in-memory `config.profile`.
    - `MusicBot.updateProfile(profilePatch)`:
      - Merges updates into `config.profile`.
      - Updates Discord user username and avatar when changed.
      - Syncs temp/permanent channel state (rejoins target channel, manages temp channel lifecycle).
      - Calls `_updatePresence()` to adjust status and activity.
  - Settings changes:
    - Bot channel (`permChannelId`) and prefix are edited via the `/dashboard` settings modal:
      - `BotProfileManager.updatePermChannel(botId, permChannelId)` updates DB + JSON and triggers runtime updates.
      - `SubscriptionManager.updateSubscriptionPrefix(sub.id, prefix)` updates DB + JSON and live-updates prefix for all active bots.
  - JSON fallback:
    - `MusicBot` still references `DatabaseService` directly in some legacy paths (e.g. resetting `tempChannelId` at startup), but the primary source of truth is now the SQL-backed `BotProfileManager`.

- **Per-bot vs global behavior at runtime**
  - **Per-bot**:
    - `profile` fields: name, avatarUrl, activity, permChannelId, tempChannelId, controlPanelImageUrl.
    - Voice state logic (permanent vs temp channels, auto-return behavior) is driven by per-bot `profile`.
  - **Per-subscription / per-server**:
    - `subscription.prefix` is shared by all bots in the subscription.
    - `serverId` is stored per-bot in `bots.server_id`, and also available on the subscription.
  - **Global**:
    - Ramadan mode is global across all bots and subscriptions and is read at startup and during runtime (via `BotManager.getRamadanModeEnabled` and `SubscriptionManager.getRamadanModeEnabled`).

### 5.2 Alignment with TODO

The TODO specifies that bot config must be scoped by:

- `subscription_id`
- `bot_id`
- `server_id`

And config fields should include:

- `panel_channel`
- `owners[]`
- `color`
- `panel_image`
- `prefix`

Alignment:

- **Scoping**
  - `bot_id`:
    - Every runtime, profile, and bot row is keyed by `bot_id`; this is the primary identifier everywhere.
  - `subscription_id`:
    - Bots are linked to subscriptions via the `bots.subscription_id` column, and runtime configs receive the subscription object explicitly.
  - `server_id`:
    - `bots.server_id` exists (via migration 003), and is used by `BotProfileManager.getServerBotProfiles` and by `BotManager.getBotsForServer`.
    - `MusicBot.config.serverId` is passed at startup and used in voice-related operations and leader election.
  - In practice, configuration is already effectively scoped by `(subscription_id, bot_id, server_id)`, even though the schema doesn’t expose a single unified config table for this triple.

- **Config fields**
  - `panel_channel`:
    - Mapped to `bot_profiles.perm_channel_id` (and `temp_channel_id` for temp channels).
  - `owners[]`:
    - Subscription ownership and admins are represented by:
      - `subscriptions.owner_id` (primary owner).
      - `subscription_admins` table (`user_id` per subscription) – not yet exposed in dashboard commands but available in the schema.
    - Runtime permission checks in `dashboardHandler` enforce that only `owner_id` can start/stop/restart a bot.
  - `color`:
    - There is no per-bot color field today; dashboard UI uses static colors (e.g., `Colors.Aqua`).
  - `panel_image`:
    - `bot_profiles.control_panel_image_url` exists and is used as the “control panel image” field conceptually.
  - `prefix`:
    - Stored at subscription level (`subscriptions.prefix`) and applied to all bots in the subscription:
      - `MusicBot.messageCreate` uses `this.config.subscription.prefix` for command parsing.

### 5.3 Gaps & inconsistencies

- **Partial use of JSON profiles**
  - While SQL is the canonical store, `BotProfileManager` and `MusicBot` still read/write JSON profiles for backward compatibility:
    - This creates dual sources of truth and potential divergence if JSON and SQL ever get out of sync.

- **Owners vs per-bot permissions**
  - Ownership is modeled at the subscription level, not per bot:
    - All bots in a subscription share the same `owner_id`.
  - `subscription_admins` is not yet integrated into dashboard permission checks:
    - Only the owner can issue start/stop/restart via `/dashboard`.
    - There is no command surface for adding/removing subscription admins, even though the table exists.

- **Missing `color` as a first-class config**
  - There is no color field associated with each bot or subscription.
  - If “panel color” becomes important, it will need to be added to `bot_profiles` (or a separate config table) and propagated to dashboard components.

- **Scattered config responsibilities**
  - Some profile responsibilities (like resetting `tempChannelId`) are implemented directly in `MusicBot` using `DatabaseService`.
  - Others are via `BotProfileManager` and `SubscriptionManager`.
  - This mixing makes it harder to reason about where configuration lives and how it is updated.

### 5.4 Recommended changes

- **Finish migration away from JSON configs**
  - Treat `bot_profiles` and `subscriptions` as the single source of truth:
    - Gradually remove direct `DatabaseService` usage from `MusicBot` and related runtime code.
    - Keep JSON writes only as an optional backup/export mechanism, not as an authoritative store.

- **Normalize a unified config model**
  - Clearly document and enforce that bot runtime configuration is determined by:
    - `subscriptions` (shared fields: prefix, status, possibly future shared flags).
    - `bots` (linking subscription + server).
    - `bot_profiles` (visuals, channels, panel image).
  - Optionally introduce a view or helper in code that returns a single object:
    - `{ subscriptionId, botId, serverId, prefix, panelChannelId, owners[], color, panelImage, ramadanModeEnabled }`.

- **Expose and enforce owners/admins**
  - Integrate `subscription_admins` into dashboard permission checks:
    - Allow admins (not just owners) to control bots and edit profiles/settings.
  - Add commands to manage admins (add/remove) as part of the dashboard or admin surface.

- **Add optional `color` support**
  - Add a `color` field to `bot_profiles` (and corresponding UI in `/dashboard`) if a color-coded panel is desired.
  - Use this color when building dashboard containers for individual bots.

- **Centralize runtime reload paths**
  - Ensure all config changes go through managers:
    - Bot profile-related changes via `BotProfileManager`.
    - Subscription-level changes via `SubscriptionManager`.
  - Avoid ad-hoc DB writes from runtime code so that the path from UI to DB to runtime is always clear and auditable.

## 6. Notification Domain

### 6.1 Current implementation

- **Core service**
  - `[src/MainController/services/NotificationService.js](../src/MainController/services/NotificationService.js)`:
    - Initialized with the main Discord `client` in `MainController`.
    - Core helpers:
      - `_getBotDetails(botId)` – fetches the Discord user, returns `name`, `avatar`, and `id`.
      - `_sendToUser(userId, container)` – sends a ComponentsV2 container as a DM, logging success/failure.
    - High-level notification methods:
      - `notifyBotCreated(botId, ownerId, duration)`.
      - `notifySubscriptionExtended(botId, ownerId, addedDuration, newEndDate)`.
      - `notifySubscriptionExpired(botId, ownerId)`.
      - `notifySubscriptionExpiring(botId, ownerId, timeRemaining)`.
      - `notifyBotRemoved(botId, ownerId)`.
    - Log channel integration:
      - `logToDiscord(category, logData)`:
        - Reads `log_channel_settings` for the `category`.
        - If enabled, fetches the channel and sends a system audit message (ComponentsV2) with:
          - Action, user, target (bot/server), timestamp, and JSON `details`.

- **Usage across domains**
  - **Subscriptions**:
    - `SubscriptionManager._sendExpirationWarnings` calls `notifySubscriptionExpiring` for each bot in expiring subscriptions.
    - `SubscriptionManager._checkExpiredSubscriptions` calls `notifySubscriptionExpired` when expiring subscriptions are processed.
    - `SubscriptionManager.deleteSubscription` calls `notifyBotRemoved` once per bot in the subscription.
  - **Codes / subscription activation**:
    - The redeem create flow in `redeemHandler` calls `notifyBotCreated` for the primary bot after successful activation.
  - **System audits**:
    - `AuditManager` calls `NotificationService.logToDiscord` for audit logs categorized as `tokens`, `low`, `high`, `redeems`, `code_generates`, `profiles`, `start_working`, etc.
  - **Stock / health**:
    - `TokenStockService` has its own `notifyOwners` method to DM system owners when stock or token health is low:
      - This is conceptually part of the notification domain but implemented locally in the stock service (not via `NotificationService`).

### 6.2 Integration points

Currently integrated:

- Stock:
  - Owner notifications on low stock/health via `TokenStockService.notifyOwners` (custom DM implementation).
- Subscriptions:
  - Expiring soon (DM).
  - Expired (DM).
  - Bot removal on subscription deletion (DM).
- Codes:
  - New-bot activation (DM).
- Runtime & system:
  - Audit-driven log messages to configured Discord channels via `logToDiscord`.

Planned/ideal (per TODO and overall architecture):

- Stock/inventory:
  - Token added/removed.
  - Token marked as broken/disabled.
  - Threshold-based low stock alerts.
- Subscription lifecycle:
  - Give/create, remove/cancel.
  - Freeze/unfreeze.
  - Renewals (including via codes).
  - Manual admin actions (e.g., admin-added, status changes).
- Codes:
  - Code generated.
  - Code redeemed (success/failure).
  - Code exhausted/disabled.
- Runtime:
  - Bot restart, crash, recovery.
  - Config changes affecting behavior (e.g., permanent channel changed).

### 6.3 Gaps & inconsistencies

- **Split notification responsibilities**
  - `TokenStockService` sends owner DMs directly instead of going through `NotificationService`, which:
    - Duplicates DM logic.
    - Makes it harder to centrally configure notification behavior.

- **Partial coverage of lifecycle events**
  - Many important events are not yet surfaced via DMs or log channels:
    - Code generation and exhaustion notifications to code creators.
    - Successful/failed code redemptions to users beyond ephemeral UI messages.
    - Freeze/unfreeze (once implemented), renewals, and cancellations.
    - Runtime-level failures or restarts (e.g., if a bot repeatedly fails to start due to invalid tokens).

- **No explicit notification preferences**
  - All notifications are hard-coded:
    - There is no per-admin/client preference model (e.g., “DM me on expiration but not on creation”).
    - Log channel routing is configurable per category, but DM routing is not (always to `ownerId` or system `OWNER_IDS`).

- **Limited event modeling**
  - Notifications are triggered by direct method calls:
    - There is no event bus or structured event type system that other services can subscribe to.

### 6.4 Recommended changes

- **Centralize notification dispatch**
  - Route all user-facing notifications through `NotificationService`:
    - Refactor `TokenStockService.notifyOwners` to call a new `NotificationService.notifyStockAlert(...)`.
    - Keep `NotificationService` as the single place where DMs and ComponentsV2 payloads are constructed and sent.

- **Define a clear event model**
  - Introduce typed events (even if only in code, not as a separate service):
    - Examples: `STOCK_LOW`, `TOKEN_BROKEN`, `SUBSCRIPTION_CREATED`, `SUBSCRIPTION_EXPIRED`, `SUBSCRIPTION_FROZEN`, `CODE_REDEEMED`, `CODE_EXHAUSTED`, `BOT_RESTARTED`.
  - Have domain services emit these events to a central notification handler that decides:
    - Whether to DM, log to channels, or both.

- **Expand coverage to all key lifecycle events**
  - Ensure the notification service covers:
    - Stock domain:
      - When a token is added, broken, disabled, or removed (with optional aggregation).
    - Subscription domain:
      - On give/create, remove/cancel, freeze/unfreeze, renew, and expiration warnings/expirations (already partly covered).
    - Code domain:
      - Code generated (to creator).
      - Code redeemed (success/failure).
      - Code exhausted or disabled (to creator and maybe admins).
    - Runtime domain:
      - Bot crashes, restarts, or repeated login failures tied to token problems.

- **Prepare for future dashboard/API**
  - Shape notification payloads so they can later be surfaced in a web dashboard:
    - Keep `logData.details` JSON-serializable and compact.
    - Consider saving notification events in a dedicated table (e.g., `notifications`) for in-dashboard history and filtering.

- **Optional preferences layer**
  - Over time, introduce a simple preferences model (per-admin/per-owner) for controlling which DM notifications they receive.

## 7. Dashboard Layer (Discord Interface as Interim)

### 7.1 Current Discord surface

- **Client-facing**
  - `/dashboard` ([`commands/Public/dashboard.js`](../src/MainController/commands/Public/dashboard.js)):
    - Lists all bots owned by the calling user across all their subscriptions.
    - Shows basic info: bot name, ID, subscription expiry date.
    - Presents a select menu for choosing a bot to manage.
  - `dashboardHandler` ([`events/interactionCreate/dashboardHandler.js`](../src/MainController/events/interactionCreate/dashboardHandler.js)):
    - `dashboard_select_bot` → `showBotControls`:
      - Shows a per-bot control panel with:
        - Status, expiry (relative timestamp), server ID.
        - Buttons: Start, Stop, Restart, Edit Profile, Edit Settings (and Update Token for system owners).
    - Buttons:
      - `dash_start_`, `dash_stop_`, `dash_restart_`:
        - Call `SubControllerManager` to start/stop/restart bots.
        - Log actions via `AuditManager` and ensure only the subscription owner can invoke them.
      - `dash_profile_edit_`:
        - Opens a modal to change name, avatar URL, and activity.
      - `dash_settings_edit_`:
        - Opens a modal to select the permanent voice channel and edit the subscription prefix.
      - `dash_token_edit_` (system owner only):
        - Opens a modal to update the bot token and client ID, with safety checks and migration support.

- **Admin/owner-facing**
  - `/controller` ([`commands/Admin/controller.js`](../src/MainController/commands/Admin/controller.js)):
    - Owner-only command with subcommands:
      - `bots list`:
        - Lists all subscriptions and bots across servers.
        - Shows per-bot status (online/starting/offline/error) and expiry.
        - Supports pagination.
      - `system migrate`:
        - Triggers JSON-to-SQLite migration.
      - `system stats`:
        - Shows system uptime, memory usage, number of bots and subscriptions, and token stock summary.
      - `system ramadan`:
        - Toggles global Ramadan mode and propagates flag to running bots.
  - `/tokens` (admin token stock management) and `/generate` (license/code generation) are also owner-only and part of the admin dashboard layer.

### 7.2 Alignment with TODO dashboard goals

The TODO for the dashboard layer includes:

- Build API layer:
  - Subscription endpoints.
  - Bot management endpoints.
  - Code endpoints.
- Add authentication middleware.
- Scope all actions by subscription.
- Dashboard features:
  - Freeze button.
  - Renew via code modal.
  - Bot restart.
  - Bot profile controls.

Alignment:

- **API layer vs Discord surface**
  - Currently, the “API” is entirely Discord-slash-command-driven:
    - There is no HTTP API yet.
    - Commands and interaction handlers effectively act as a controller layer bound to Discord.
  - Actions are already scoped by subscription via:
    - `SubscriptionManager.getUserSubscriptions`, `getSubscription`.
    - Owner checks in `dashboardHandler`.

- **Features**
  - **Bot restart**:
    - Implemented via `dash_restart_` in the dashboard and backed by `SubControllerManager` + `BotManager`.
  - **Bot profile controls**:
    - Implemented via profile and settings modals:
      - Name, avatar, activity, permanent channel, and subscription prefix.
  - **Renew via code**:
    - Implemented via `/redeem`:
      - Extend flows allow a user to extend subscriptions using codes with UI flows (select subscription, apply code).
  - **Freeze button**:
    - Not implemented yet in any command or modal.

- **Authentication & permissions**
  - Discord-based auth:
    - Uses `MainController.isOwner` to distinguish system owners from regular users.
    - Uses `SubscriptionManager.getUserSubscriptions` + `owner_id` to ensure only the owner can control their bots.
  - There is no HTTP-level auth yet, but the patterns for scoping by subscription and owner are already in place and can be reused.

### 7.3 Gaps & recommendations

- **Missing HTTP API**
  - To evolve toward a full SaaS dashboard, introduce an HTTP API that mirrors the Discord command surface:
    - `/api/subscriptions` – list, view, create, extend, freeze, cancel.
    - `/api/bots` – start, stop, restart, view config.
    - `/api/codes` – generate, list, delete/disable, redeem.
    - Authenticate via Discord OAuth or another identity provider and reuse subscription ownership checks.

- **No freeze controls in dashboard**
  - Once the freeze system is implemented at the subscription level, add:
    - A Freeze/Unfreeze button in the `/dashboard` UI for eligible subscriptions/bots.
    - Clear information about remaining freeze eligibility (single-use per subscription).

- **Limited subscription visibility**
  - Clients see bots and expiry per bot, but there is no dedicated “my subscriptions” view:
    - Add a `/subscriptions` or extended `/dashboard` mode that:
      - Lists subscriptions with attributes (status, end date, bot count, server, freeze status).
      - Offers actions: freeze/unfreeze, renew (via codes), view history.

- **Admin controls for subscription admins**
  - Expose commands to manage `subscription_admins`:
    - Add/remove admins on a subscription.
    - Reflect these admins in dashboard permission checks.

- **Surface analytics and logs**
  - For owners and admins, add dashboard views (or slash-command summaries) that:
    - Show recent audit events for their subscriptions (from `audit_logs`).
    - Summarize code usage and renew history per subscription.

## 8. System Hardening & Cross-Cutting Concerns

### 8.1 Consistency and allocation invariants

- **Current state**
  - Subscriptions, bots, tokens, and codes are all persisted in SQLite with foreign keys:
    - `bots.subscription_id` ↔ `subscriptions.id`.
    - `bots.token_id` ↔ `tokens.id`.
    - `license_usage.subscription_id` ↔ `subscriptions.id`.
  - `SubscriptionManager.addBotToSubscription` enforces:
    - Bot uniqueness across subscriptions.
    - `max_bots` caps.
  - Redeem flows enforce:
    - Sufficient stock before consumption.
    - Rollbacks for errors (subscription deletion, token release, license usage revert).

- **Risks**
  - Tokens do not yet have `subscription_id`, making some cross-checks more complex.
  - JSON fallbacks for subscriptions and profiles can drift from SQL state if not kept perfectly in sync.

### 8.2 Time handling

- **Current state**
  - All core time calculations (expiry, durations, warnings) are server-side:
    - `calculateEndDate`, `isExpired`, `formatTimeRemaining`, `parseDuration` live in `shared/utils/helpers.js`.
  - `SubscriptionManager` uses `end_date` and `duration` consistently.
  - License durations are parsed and applied via the same helpers.

- **Risks**
  - Absence of explicit freeze fields; any future freeze logic must carefully adjust `end_date` to avoid drift.

### 8.3 Logging & observability

- **Current state**
  - `logger` provides process-level logs with levels and components.
  - `AuditManager` records structured actions (`audit_logs`) and forwards them to `NotificationService.logToDiscord`.
  - Key domains already log:
    - Code generation and redemption.
    - Subscription creation, extension, expiration, and deletion.
    - Bot start/stop/restart and profile/settings changes.
    - Token stock changes and usage.

- **Risks / gaps**
  - Some legacy paths and JSON fallback logic have weaker logging.
  - There is no single “owner dashboard” for audit logs yet—data exists but isn’t exposed directly to clients.

### 8.4 Concurrency and race conditions

- **Current state**
  - SQLite’s single-process model prevents low-level write collisions, but higher-level races can still occur:
    - Multiple `/redeem` flows on the same code or subscription.
    - Simultaneous operations that change `end_date` (extend) and future freeze logic.
  - `validateAndUseLicense` and related update statements are atomic for license use counting.

- **Risks**
  - Higher-level operations (validate → UI → consume) span multiple steps and user interactions.
  - Future freeze operations may race with renewals if not carefully serialized.

### 8.5 Recommended hardening steps

- **Consolidate data sources**
  - Finish migration away from JSON as a primary store; keep SQL authoritative for:
    - Subscriptions, bots, profiles, tokens, codes, and configs.

- **Strengthen allocation invariants**
  - Add `subscription_id` to `tokens` and enforce:
    - Tokens with `status = assigned` must always have a valid `subscription_id` + `used_by_bot_id`.
  - Add periodic integrity checks (or an admin command) to detect:
    - Orphaned bots, tokens, and profiles.

- **Enhance logging coverage**
  - Ensure all critical flows (stock refresh, license redemption, freeze/unfreeze, renewals) log both successes and failures with enough detail for replay/debugging.

- **Guard complex operations with higher-level locks**
  - For operations that affect the same subscription and/or code:
    - Use an in-process mutex keyed by `subscription_id` or `code` to serialize complex operations like renew + freeze + multi-bot redeem.

- **Add targeted health checks**
  - Extend existing workers (`SubscriptionManager`, `TokenStockService`) to:
    - Periodically verify invariants (e.g., no expired subscriptions with running bots).
    - Alert admins via notifications and logs if inconsistencies are found.

## 9. Prioritized Roadmap

### Phase 1 – Safety & Observability

- Normalize and centralize:
  - Finish SQL as the single source of truth (subscriptions, profiles, tokens, codes), retiring JSON for primary reads.
  - Add `status` and optional `subscription_id` to `tokens`.
  - Ensure all critical flows (redeem, stock refresh, subscription monitoring) have complete audit and notification coverage.

### Phase 2 – Feature Completion & UX

- Implement missing core features from the TODO:
  - Subscription freeze/unfreeze (schema + flows + notifications).
  - Soft cancel vs hard delete for subscriptions.
  - Code management commands (`/show-codes`, `/delete-code`/`/disable-code`) and user-facing history.
  - Dashboard enhancements:
    - Clear subscription views, freeze button, renew-via-code UX, and richer bot profile controls (including optional color).
  - Integrate `subscription_admins` into permissions and dashboard flows.

### Phase 3 – SaaS API & Dashboard

- Introduce an HTTP API mirroring the Discord surface:
  - Authenticated subscription, bot, and code endpoints scoped by owner and subscription.
  - Expose audit logs and notification events in a dashboard UI for both clients and admins.
- Gradually move from Discord-only dashboard interactions to a full web-based dashboard, reusing the same domain services and hardening guarantees established in earlier phases.
