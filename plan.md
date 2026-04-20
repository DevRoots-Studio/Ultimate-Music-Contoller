# Production Remediation and Refactor Plan

## Execution Rules

1. Freeze feature work until Phase 1 and Phase 2 are complete.
2. Route every state-changing operation through application services and a single SQLite transaction boundary.
3. Remove all direct database writes from command handlers, dashboard handlers, and bot runtime modules.
4. Treat SQLite as the only runtime persistence layer after Phase 2 cutover.
5. Keep secrets out of source code, JSON files, stdout logs, Discord messages, audit payloads, and config tables.
6. Do not preserve legacy field shapes unless they are required for live migration compatibility.
7. All destructive owner commands must require an explicit confirmation step and must emit audit logs.
8. All startup restoration logic must read `subscriptions`, `bots`, `tokens`, and `desired_state` from SQL only.
9. Ship each phase behind a deployment gate with a rollback checkpoint.

## Target Module Layout

- Existing modules to refactor:
  - `src/MainController/MainController.js`
  - `src/MainController/managers/SubscriptionManager.js`
  - `src/MainController/managers/TokenManager.js`
  - `src/MainController/managers/LicenseManager.js`
  - `src/MainController/managers/BotProfileManager.js`
  - `src/MainController/managers/SubControllerManager.js`
  - `src/MainController/managers/AuditManager.js`
  - `src/MainController/services/NotificationService.js`
  - `src/MainController/services/TokenStockService.js`
  - `src/MainController/services/MigrationService.js`
  - `src/MainController/commands/**/*`
  - `src/MainController/events/interactionCreate/**/*`
  - `src/SubController/SubController.js`
  - `src/SubController/managers/BotManager.js`
  - `src/MusicBot/MusicBot.js`
  - `src/MusicBot/Commands/**/*`
  - `src/shared/database/SQLiteService.js`
  - `src/config/config.js`
  - `src/shared/utils/logger.js`
  - `src/shared/utils/interactionLogger.js`
  - `src/shared/services/RamadanContentGuardService.js`
  - `database/migrations/*`
- New modules to introduce:
  - `src/shared/security/SecretManager.js`
  - `src/shared/security/KeyringProvider.js`
  - `src/shared/security/RedactionService.js`
  - `src/shared/database/repositories/SubscriptionRepository.js`
  - `src/shared/database/repositories/TokenRepository.js`
  - `src/shared/database/repositories/BotRepository.js`
  - `src/shared/database/repositories/ProfileRepository.js`
  - `src/shared/database/repositories/LicenseRepository.js`
  - `src/shared/database/repositories/AuditRepository.js`
  - `src/shared/database/repositories/NotificationRepository.js`
  - `src/MainController/services/AuthorizationService.js`
  - `src/MainController/services/SubscriptionService.js`
  - `src/MainController/services/TokenLifecycleService.js`
  - `src/MainController/services/BotOrchestrationService.js`
  - `src/MainController/services/ProfileService.js`
  - `src/MainController/services/LicenseService.js`
  - `src/MainController/services/IntegrityService.js`
  - `src/MainController/services/SystemResetService.js`
  - `src/MainController/services/StatsService.js`
  - `src/MainController/services/NotificationAdminService.js`
  - `src/MainController/commands/System/system.js`
  - `scripts/db/export-legacy-snapshots.js`
  - `scripts/db/reconcile-legacy-data.js`
  - `scripts/db/check-integrity.js`
  - `scripts/db/check-orphans.js`
  - `scripts/security/rotate-encryption-key.js`
  - `tests/unit/*`
  - `tests/integration/*`

## Phase 1 - Critical Fixes

### 1.1 Secret purge and bootstrap hardening

Tasks

1. Remove the hardcoded DeepSeek API key from `src/shared/services/RamadanContentGuardService.js`.
2. Stop loading the Main Controller token from JSON-backed config. Load `MAIN_CONTROLLER_TOKEN` from the process environment only.
3. Introduce `SecretManager` with AES-256-GCM encryption, key versioning, and deterministic HMAC fingerprinting for token deduplication.
4. Introduce `KeyringProvider` that reads:
   - `APP_SECRET_KEY_CURRENT_VERSION`
   - `APP_SECRET_KEY_V1`, `APP_SECRET_KEY_V2`, ...
   - `MAIN_CONTROLLER_TOKEN`
   - `RAMADAN_GUARD_API_KEY`
5. Add `RedactionService` to scrub Discord tokens, bearer tokens, API keys, and encrypted payload blobs from:
   - application logger output
   - audit log payloads
   - Discord interaction logging
   - thrown error messages returned to users
6. Replace any direct token string propagation with short-lived decrypted buffers inside bot startup only.
7. Zero out token buffer references after bot login resolves or fails.
8. Remove any code path that echoes token values into replies, embeds, audit details, or console errors.

Affected files/modules

- `src/shared/services/RamadanContentGuardService.js`
- `src/MainController/MainController.js`
- `src/shared/utils/logger.js`
- `src/shared/utils/interactionLogger.js`
- `src/MainController/managers/TokenManager.js`
- `src/SubController/managers/BotManager.js`
- `src/config/config.js`
- New `src/shared/security/*`

Migration steps

1. Add a bridge migration `011_token_secret_bridge.sql` to extend the existing `tokens` table with encrypted secret columns:
   - `secret_ciphertext`
   - `secret_iv`
   - `secret_auth_tag`
   - `key_version`
   - `secret_fingerprint`
2. Run a one-time backfill script to encrypt existing token plaintext, populate fingerprint columns, validate decryptability, and then set the plaintext `token` column to `NULL`.
3. Export the old plaintext token list to an offline encrypted operator-only backup before nulling the column.
4. Switch runtime reads to `SecretManager.decryptToken(tokenRow)` before removing the plaintext column in Phase 2.

Risks

- Bad key provisioning will prevent bots from starting.
- Partial encryption backfill can orphan bot/token assignments if not validated before nulling plaintext.
- Redaction rules can hide stack details if overly aggressive.

### 1.2 License flow bug fix

Tasks

1. Normalize identity semantics:
   - `actorUserId` = Discord user invoking the action
   - `beneficiaryUserId` = owner receiving the subscription or extension
2. Refactor license validation and consumption into `LicenseService` methods:
   - `validateRedeemableCode(code, beneficiaryUserId)`
   - `consumeForCreate({ code, actorUserId, beneficiaryUserId, subscriptionId, maxBots })`
   - `consumeForExtend({ code, actorUserId, beneficiaryUserId, subscriptionId })`
3. Reorder create flow so the subscription container is created first in the same transaction, then the code is consumed with the new `subscriptionId`, then tokens/bots are provisioned.
4. Always insert a `license_usage` row for both create and extend flows.
5. Reject second redemption of the same code by the same beneficiary owner.
6. Add audit entries for:
   - validation failed
   - code consumed
   - rollback executed
   - beneficiary mismatch blocked

Affected files/modules

- `src/MainController/commands/License/redeem.js`
- `src/MainController/events/interactionCreate/redeemHandler.js`
- `src/MainController/managers/LicenseManager.js`
- `src/MainController/managers/SubscriptionManager.js`
- `src/MainController/managers/AuditManager.js`
- New `src/MainController/services/LicenseService.js`

Migration steps

1. Add a bridge migration `012_license_usage_bridge.sql` only if new columns are needed before Phase 2.
2. Backfill historical `license_usage` rows from `audit_logs` where possible.
3. Mark unrecoverable historical rows with an operator report rather than fabricating data.

Risks

- Current create flow rollback must be rewritten transactionally to avoid consuming codes before subscription creation.
- Historical recovery will be incomplete because existing `license_usage` is empty.

### 1.3 Subscription state enforcement and start/restart gate

Tasks

1. Introduce `SubscriptionService.assertStartable(subscriptionId)`:
   - only `active`
   - `ends_at > now`
   - no `cancelled_at`
   - bot `desired_state != retired`
   - token state not `broken`, `disabled`, or `revoked`
2. Use that guard in:
   - dashboard start
   - dashboard restart
   - automatic restore on startup
   - any future owner/system bot start command
3. Prevent restore of expired or cancelled subscriptions during `SubController.restoreActiveBots()`.
4. Return operator-safe error messages with exact blocker cause.
5. Add audit log events for blocked start attempts.

Affected files/modules

- `src/MainController/events/interactionCreate/dashboardHandler.js`
- `src/SubController/SubController.js`
- `src/SubController/managers/BotManager.js`
- `src/MainController/managers/SubscriptionManager.js`
- New `src/MainController/services/SubscriptionService.js`
- New `src/MainController/services/BotOrchestrationService.js`

Migration steps

- No schema migration required if implemented against current bridge schema.

Risks

- Existing active-but-broken subscriptions will stop auto-restoring after this gate is applied.
- Operators may discover production subscriptions that currently run despite invalid token health.

### 1.4 Token state repair and invariant enforcement

Tasks

1. Create `IntegrityService` invariant checks for:
   - token marked available but bound to a bot
   - token marked assigned with no bot
   - active bot without valid token
   - active subscription with zero runnable bots when `desired_state = running`
   - duplicate client IDs
   - duplicate fingerprints
2. Add a one-time repair routine to:
   - relink orphan `bots` to `tokens` by client ID/fingerprint
   - mark mismatched rows `broken`
   - detach unusable tokens from active bot records
3. Make `bots.token_id` the only allowed runtime source of assignment after Phase 2.
4. Reject starting a bot if the token health is `broken`, `disabled`, or `revoked`.
5. Add a `tokens validate` owner command in Phase 4 that runs the same validator.

Affected files/modules

- `src/MainController/managers/TokenManager.js`
- `src/MainController/services/TokenStockService.js`
- `src/SubController/managers/BotManager.js`
- New `src/MainController/services/IntegrityService.js`
- New `scripts/db/check-integrity.js`

Migration steps

1. Run integrity report before any destructive repair.
2. Export repair plan to disk.
3. Apply transactional repair script against SQLite.
4. Re-run integrity report and attach output to deployment notes.

Risks

- Repair scripts can detach tokens from bots that currently depend on JSON fallback.
- Some active subscriptions may become unrunnable until replacement tokens are supplied.

### 1.5 NULL-safe profile updates

Tasks

1. Remove `COALESCE(excluded.field, existing.field)` from profile updates.
2. Replace profile mutations with explicit update builders:
   - provided field with non-null value -> set value
   - provided field with null -> set `NULL`
   - omitted field -> do not modify
3. Remove `tempChannelId` from persistent profile storage in Phase 2.
4. Introduce `ProfileService.updateProfile(botId, patch)` and `ProfileService.clearFields(botId, fields[])`.
5. Add tests for clearing:
   - `avatar_url`
   - `banner_url`
   - `status_text`
   - `permanent_voice_channel_id`
   - `control_panel_image_url`

Affected files/modules

- `src/MainController/managers/BotProfileManager.js`
- `src/MusicBot/MusicBot.js`
- `src/MusicBot/Commands/come.js`
- `src/MusicBot/Commands/leave.js`
- New `src/MainController/services/ProfileService.js`

Migration steps

- No bridge migration required before Phase 2.

Risks

- Existing code depends on profile updates as upserts; patch semantics must be consistent across all callers.

### Phase 1 deployment gate

Ship only when all conditions are true.

1. No hardcoded secrets remain in source.
2. Main Controller boots with env-only secrets.
3. Token rows are encrypted or blocked from use.
4. Create flow writes `license_usage`.
5. Dashboard cannot start expired or cancelled subscriptions.
6. Integrity report is clean enough for Phase 2 migration.

## Phase 2 - Data Layer Refactor

### 2.1 Build SQL-only repository layer

Tasks

1. Replace `DatabaseService` usage everywhere with repository classes backed by `SQLiteService`.
2. Remove all JSON fallback reads and writes from:
   - `SubscriptionManager`
   - `TokenManager`
   - `LicenseManager`
   - `BotProfileManager`
   - `MainController.isOwner`
   - redeem/dashboard handlers
   - token stock checks
3. Restrict `SQLiteService` to:
   - transaction helper
   - connection bootstrap
   - prepared statements
   - migration runner
4. Move all SQL into repository modules or migration scripts. Command handlers must not build SQL strings.
5. Move system owners, interaction logger config, color, and Ramadan mode to SQL-backed `system_settings`.

Affected files/modules

- `src/shared/database/DatabaseService.js`
- `src/shared/database/SQLiteService.js`
- `src/MainController/managers/*`
- `src/MainController/events/interactionCreate/*`
- `src/MainController/commands/*`
- `src/config/config.js`
- New `src/shared/database/repositories/*`

Migration steps

1. Create `013_system_settings.sql` if `system_settings` is introduced before the full rebuild.
2. Backfill:
   - `system.owner_ids`
   - `ui.embed_color`
   - `feature.ramadan_mode_enabled`
   - `interaction_logger.*`
3. Update runtime to fail fast if any code path attempts to access `DatabaseService`.

Risks

- Hidden JSON dependencies will only appear when the runtime path is exercised.
- Old docs and operational habits may still edit JSON files after cutover.

### 2.2 Rebuild the schema with strict relations

Tasks

1. Create a new migration series that rebuilds the schema into a clean v2 layout.
2. Use new tables with `_v2` suffix during migration, backfill, validate, then rename into place.
3. Enforce `PRAGMA foreign_keys = ON` at bootstrap and fail startup if it is off.
4. Drop denormalized assignment fields:
   - `tokens.used_by_bot_id`
   - `tokens.subscription_id`
   - `bots.server_id`
   - `bot_profiles.temp_channel_id`
   - plaintext token fields
5. Replace string-concatenated IDs with stable primary keys where needed:
   - `subscriptions.id` stays text
   - `bots.id` becomes stable internal bot record ID
   - `bots.discord_client_id` holds the Discord application identity
6. Add `bots.slot_index` and `bots.desired_state`.
7. Move token binding to `bots.token_id UNIQUE NOT NULL`.
8. Add status constraints, unique constraints, check constraints, and indexes defined in the schema section below.

Affected files/modules

- `database/migrations/*`
- `src/shared/database/SQLiteService.js`
- `src/shared/database/repositories/*`
- `src/MainController/managers/*`
- `src/SubController/managers/BotManager.js`
- `src/MusicBot/MusicBot.js`

Migration steps

1. Put the system in maintenance mode.
2. Stop subscription mutation commands.
3. Run `scripts/db/export-legacy-snapshots.js` to save:
   - current SQLite dump
   - legacy JSON snapshots
4. Run `scripts/db/reconcile-legacy-data.js` to identify rows missing from SQLite but present in JSON.
5. Create and populate v2 tables from SQLite first.
6. Import only operator-approved missing legacy rows from JSON snapshot exports.
7. Backfill stable `bots.id`, `slot_index`, `desired_state`, encrypted token metadata, and normalized license usage rows.
8. Validate:
   - no orphan foreign keys
   - no invalid token state transitions
   - no duplicate slot indexes
   - every non-retired bot has a valid token
9. Rename v2 tables into final names inside a controlled cutover window.
10. Re-run integrity scripts before reopening writes.

Risks

- Existing live drift between SQLite and JSON requires operator review before import.
- Schema rebuild can break start-up restoration if service code is not deployed atomically with the migration.

### 2.3 Remove JSON completely

Tasks

1. Delete `src/shared/database/DatabaseService.js`.
2. Delete JSON data files from the runtime path:
   - `database/data/config.json`
   - `database/data/subscriptions.json`
   - `database/data/tokens.json`
   - `database/data/codes.json`
   - `database/data/logs.json`
   - `database/data/subcontrollers.json`
3. Delete JSON migration/compatibility code:
   - JSON writes in managers
   - JSON reads in startup
   - JSON fallback in token/profile/license/subscription flows
4. Remove `Config.DATABASE.DRIVER = "json"` and any stale JSON comments.
5. Replace old migration service with a SQL-only bootstrap validator or archive it under `scripts/legacy/`.
6. Fail CI if any import of `st.db` remains.

Affected files/modules

- `src/shared/database/DatabaseService.js`
- `database/data/*`
- `src/MainController/services/MigrationService.js`
- `src/config/config.js`
- all manager modules containing `DatabaseService`

Migration steps

1. Remove the files only after SQLite v2 is live and validated.
2. Keep offline backups outside the repo/workspace.
3. Add a CI grep check that blocks `st.db`, `DatabaseService`, and `database/data/*.json`.

Risks

- Any hidden dependency on JSON will hard-fail immediately after cutover.

### Phase 2 deployment gate

Ship only when all conditions are true.

1. Runtime has zero `DatabaseService` imports.
2. SQLite is the only state source.
3. Foreign keys are enforced.
4. Plaintext token columns are gone.
5. Integrity and orphan checks pass.

## Phase 3 - Feature Completion

### 3.1 Complete multi-bot subscription support

Tasks

1. Make `max_bots` authoritative.
2. Add `SubscriptionService.scaleUp(subscriptionId, count)`:
   - validate `current_bot_count + count <= max_bots`
   - allocate available tokens
   - create bot records with `slot_index`
   - create default profiles
   - set `desired_state = running`
   - start new bots if the subscription is active
3. Add `SubscriptionService.scaleDown(subscriptionId, count)`:
   - select removable bot slots
   - stop bots
   - detach/release or revoke tokens depending on operator choice
   - retire or delete bot records
4. Add `SubscriptionService.setMaxBots(subscriptionId, newMaxBots)` with validation against current active bot count.
5. Add `SubscriptionService.restoreCancelled(subscriptionId)` for owner/system restore flows.
6. Add `SubscriptionService.transferOwnership(subscriptionId, newOwnerUserId)`.
7. Ensure `dashboard` and future owner/system commands can display all bot slots under one subscription.

Affected files/modules

- `src/MainController/managers/SubscriptionManager.js`
- `src/SubController/managers/BotManager.js`
- `src/MainController/events/interactionCreate/dashboardHandler.js`
- `src/MainController/commands/Public/dashboard.js`
- New `src/MainController/services/SubscriptionService.js`
- New `src/MainController/services/BotOrchestrationService.js`

Migration steps

- No additional migration if `max_bots`, `slot_index`, and `desired_state` already exist from Phase 2.

Risks

- Scaling down can remove bots with active voice sessions unless runtime drain logic is added.
- Existing leader-election logic must be revalidated with multiple bots under one subscription.

### 3.2 Dynamic bot provisioning and identity operations

Tasks

1. Treat a bot record as a stable service slot.
2. Implement:
   - create bot slot
   - destroy bot slot
   - replace bot identity with another token/client pair
   - swap identities between two bot records
   - move bot slot between subscriptions
3. Decouple bot runtime registry keying from raw Discord client ID. Runtime registry should use `bots.id`.
4. Ensure profile, audit, and notification links survive Discord identity replacement.
5. Add bot replacement drain logic:
   - stop old runtime
   - validate new token
   - update `discord_client_id` and `token_id`
   - restart runtime
   - audit success/failure

Affected files/modules

- `src/SubController/managers/BotManager.js`
- `src/MainController/managers/TokenManager.js`
- `src/MainController/managers/BotProfileManager.js`
- `src/MainController/events/interactionCreate/dashboardHandler.js`
- New `src/MainController/services/BotOrchestrationService.js`
- New `src/MainController/services/TokenLifecycleService.js`

Migration steps

1. Backfill `bots.id` and `bots.discord_client_id` during Phase 2.
2. Update any command/input parser that currently assumes the visible bot identifier is always the primary key.

Risks

- Runtime map key migration can break leader election and profile updates if only partially refactored.

### 3.3 Runtime bot selection and load handling

Tasks

1. Extract leader-election and bot-selection logic from `MusicBot.js` into a dedicated runtime selection service.
2. Preserve current behavior:
   - bot already in the requester voice channel wins
   - otherwise free bot with the lowest slot index wins
   - global commands handled by the lowest slot index online bot
3. Add `desired_state` filtering so retired/stopped bots never participate.
4. Add subscription-level capacity checks before routing play requests.
5. Add optional load metric collection:
   - current voice occupancy
   - queue active
   - guild count
6. Use load metrics only for tie-breaking after functional affinity checks.

Affected files/modules

- `src/MusicBot/MusicBot.js`
- `src/SubController/managers/BotManager.js`
- New `src/SubController/services/BotSelectionService.js`

Migration steps

- No schema migration required if runtime state is kept in memory.

Risks

- Regressions in leader election will surface as duplicate command handling or silent command drops.

### Phase 3 deployment gate

Ship only when all conditions are true.

1. Subscriptions can scale up and down transactionally.
2. Bot identity replacement no longer migrates by raw client ID only.
3. Dashboard shows multi-bot subscriptions correctly.
4. Leader-election tests pass for multi-bot scenarios.

## Phase 4 - Full System Owner Control Layer

### 4.1 Authorization model

Tasks

1. Introduce `AuthorizationService`.
2. Define capability sets:
   - `system.subscription.manage`
   - `system.token.manage`
   - `system.bot.manage`
   - `system.profile.manage`
   - `system.license.manage`
   - `system.audit.read`
   - `system.notifications.manage`
   - `system.reset.execute`
   - `subscription.manage`
   - `subscription.profile.manage`
   - `subscription.bot.operate`
3. Load system owner IDs from `system_settings` at boot.
4. Resolve actor context once per interaction or command and pass it into every service call.
5. Remove ad hoc permission checks from command handlers and dashboard handlers.
6. Make dashboard and slash commands reuse the same capability checks.

Affected files/modules

- `src/MainController/MainController.js`
- `src/MainController/commands/**/*`
- `src/MainController/events/interactionCreate/**/*`
- New `src/MainController/services/AuthorizationService.js`

Migration steps

1. Backfill `system.owner_ids` into SQL settings during Phase 2.
2. Remove owner reads from legacy config sources.

Risks

- Capability mapping mistakes can accidentally widen or block access.

### 4.2 Slash command surface

Command root

- `/system`

Command groups and subcommands

1. `/system subscription create owner guild max_bots starts_at ends_at prefix`
2. `/system subscription delete subscription_id confirm`
3. `/system subscription extend subscription_id duration`
4. `/system subscription reduce subscription_id duration`
5. `/system subscription freeze subscription_id`
6. `/system subscription unfreeze subscription_id`
7. `/system subscription cancel subscription_id`
8. `/system subscription restore subscription_id`
9. `/system subscription set-max-bots subscription_id max_bots`
10. `/system subscription transfer-owner subscription_id new_owner`
11. `/system subscription add-admin subscription_id user`
12. `/system subscription remove-admin subscription_id user`
13. `/system subscription inspect subscription_id`
14. `/system token add token notes`
15. `/system token remove token_id confirm`
16. `/system token replace token_id new_token`
17. `/system token swap first_token_id second_token_id`
18. `/system token reassign token_id bot_id`
19. `/system token set-state token_id state`
20. `/system token rotate bot_id new_token`
21. `/system token revoke token_id`
22. `/system token pool-health`
23. `/system token inspect token_id`
24. `/system bot create subscription_id token_id slot_index desired_state`
25. `/system bot destroy bot_id release_token confirm`
26. `/system bot replace bot_id new_token_id new_client_id`
27. `/system bot swap-identity first_bot_id second_bot_id`
28. `/system bot restart bot_id`
29. `/system bot stop bot_id`
30. `/system bot force-kill bot_id`
31. `/system bot rebind-subscription bot_id subscription_id slot_index`
32. `/system bot migrate bot_id target_subscription_id slot_index`
33. `/system bot inspect bot_id`
34. `/system profile update bot_id field value`
35. `/system profile clear bot_id field`
36. `/system profile inspect bot_id`
37. `/system license create duration max_uses max_bots note expires_at`
38. `/system license disable code`
39. `/system license delete code confirm`
40. `/system license usage code`
41. `/system license inspect code`
42. `/system audit view filters`
43. `/system audit tail`
44. `/system notifications list filters`
45. `/system notifications resend notification_id`
46. `/system notifications mark-read notification_id`
47. `/system notifications delete notification_id confirm`
48. `/system stats live`
49. `/system stats subscriptions`
50. `/system stats tokens`
51. `/system stats bots`
52. `/system db integrity-check`
53. `/system db reset-all confirm`
54. `/system db reset-subscriptions confirm`
55. `/system db reset-tokens confirm`
56. `/system db reset-licenses confirm`
57. `/system db vacuum`

Handler structure

- `src/MainController/commands/System/system.js` defines the full slash tree.
- `src/MainController/services/*` own all mutation logic.
- `src/MainController/services/AuditService.js` emits append-only audit records for every subcommand.
- `src/MainController/services/NotificationAdminService.js` owns notification listing, resend, and deletion.
- `src/MainController/services/SystemResetService.js` owns reset commands and maintenance mode transitions.

Safety requirements

1. Every destructive subcommand requires:
   - typed confirmation string or modal
   - actor capability check
   - transaction wrapper
   - audit write before and after execution
2. Reset commands require:
   - maintenance mode enabled
   - zero in-flight redeem operations
   - explicit confirmation token containing the target scope
3. Token and bot replacement commands must validate the replacement token before mutating assignment.
4. Commands must display identifiers and statuses only; never display secret values.

Affected files/modules

- `src/MainController/commands/System/system.js`
- `src/MainController/events/interactionCreate/dashboardHandler.js`
- `src/MainController/commands/Subscription/subscription.js`
- `src/MainController/commands/Admin/*`
- `src/MainController/commands/Public/dashboard.js`
- New services listed above

Migration steps

1. Introduce `/system` in parallel with legacy admin commands.
2. Move legacy handlers to wrappers that call the new services.
3. Remove old admin commands only after parity and test completion.

Risks

- Large slash command tree must stay under Discord option limits.
- Direct migration from legacy commands without wrappers can disrupt operator workflows.

### 4.3 Dashboard alignment

Tasks

1. Keep `/dashboard` for subscription owners and admins.
2. Remove any privileged system-owner-only mutation from the dashboard except where explicitly intended.
3. Update dashboard actions to call shared services instead of managers directly.
4. Add multi-bot subscription views:
   - subscription summary
   - bot slot list
   - profile editor
   - start/stop/restart per slot
5. Do not expose token replacement or identity swap to non-system owners.
6. Add explicit disabled states for:
   - expired subscription
   - cancelled subscription
   - broken token
   - retired bot

Affected files/modules

- `src/MainController/commands/Public/dashboard.js`
- `src/MainController/events/interactionCreate/dashboardHandler.js`
- `src/MainController/services/AuthorizationService.js`
- `src/MainController/services/SubscriptionService.js`
- `src/MainController/services/BotOrchestrationService.js`

Migration steps

- No additional migration beyond the Phase 2 schema cutover.

Risks

- Dashboard component IDs must be versioned carefully during rollout to avoid stale interaction payloads.

### Phase 4 deployment gate

Ship only when all conditions are true.

1. `/system` covers all required owner actions.
2. All commands call shared services, not managers directly.
3. Every mutation is audited.
4. Dashboard permission checks use `AuthorizationService`.

## Phase 5 - Cleanup, Observability, and Testing

### 5.1 Remove dead and legacy code

Tasks

1. Delete:
   - `src/SubController/index.js`
   - `src/SubController/services/CommandPoller.js`
   - `src/SubController/services/HeartbeatService.js`
   - legacy JSON-backed migration code
   - stale configuration comments and flags
2. Remove any docs that instruct operators to edit JSON files or use standalone subcontroller bootstrap.
3. Archive one-time migration scripts under `scripts/legacy/` after production cutover.
4. Remove the unrelated temp moderation command if it is not part of this system.

Affected files/modules

- `src/SubController/index.js`
- `src/SubController/services/CommandPoller.js`
- `src/SubController/services/HeartbeatService.js`
- `src/MainController/services/MigrationService.js`
- `src/config/config.js`
- `src/MainController/commands/temp.js`
- `Docs/*`

Migration steps

- Delete only after Phase 4 is stable in production.

Risks

- External tooling or operators may still rely on dead entry points.

### 5.2 Observability and integrity automation

Tasks

1. Make `audit_logs` append-only for all critical actions:
   - subscription changes
   - token changes
   - bot lifecycle changes
   - profile changes
   - license operations
   - resets
2. Add `IntegrityService.runAllChecks()` and expose it to:
   - startup
   - owner command
   - CI script
3. Add scheduled health checks for:
   - token validation
   - bot online/restoration status
   - subscription expiry transitions
4. Persist notification delivery status and failure reasons.
5. Add operator reports:
   - broken token inventory
   - expired subscription inventory
   - bots blocked from start and exact reason

Affected files/modules

- `src/MainController/managers/AuditManager.js`
- `src/MainController/services/NotificationService.js`
- `src/MainController/services/TokenStockService.js`
- `src/MainController/services/StatsService.js`
- `src/MainController/services/IntegrityService.js`
- `scripts/db/check-integrity.js`
- `scripts/db/check-orphans.js`

Migration steps

- No migration required if the Phase 2 schema already contains `audit_logs` and `notifications`.

Risks

- High-frequency health checks can trigger Discord rate limits if token validation is not throttled and cached.

### 5.3 Testing layer

Tasks

1. Add test runner:
   - `vitest`
2. Add unit tests for:
   - `AuthorizationService`
   - `SubscriptionService`
   - `TokenLifecycleService`
   - `LicenseService`
   - `ProfileService`
   - `IntegrityService`
   - `BotOrchestrationService`
3. Add integration tests for:
   - create subscription redeem flow
   - extend subscription redeem flow
   - token assignment and reassignment
   - token rotation
   - expired subscription blocked start
   - cancelled subscription blocked start
   - profile field clear to `NULL`
   - multi-bot scale up/down
4. Add database validation scripts:
   - `npm run db:integrity`
   - `npm run db:orphans`
   - `npm run db:health`
5. Add CI gates:
   - unit tests
   - integration tests
   - forbidden import grep for `DatabaseService`, `st.db`, `database/data/*.json`
   - integrity script against a seeded SQLite fixture

Affected files/modules

- `package.json`
- `tests/unit/*`
- `tests/integration/*`
- `scripts/db/*`
- CI workflow files

Migration steps

- No schema migration required.

Risks

- Integration tests will require deterministic Discord client mocks and seeded SQLite fixtures.

### Phase 5 deployment gate

Ship only when all conditions are true.

1. Dead code is removed.
2. Integrity scripts run in CI.
3. Unit and integration suites cover all critical flows.
4. Operator runbooks are updated for the new command surface and secret model.

## Database Redesign

### Required schema

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE system_settings (
    key TEXT PRIMARY KEY,
    value_text TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE subscriptions (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    home_guild_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'frozen', 'cancelled', 'expired', 'pending')),
    max_bots INTEGER NOT NULL CHECK (max_bots > 0),
    prefix TEXT NOT NULL DEFAULT '',
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    freeze_used INTEGER NOT NULL DEFAULT 0 CHECK (freeze_used IN (0, 1)),
    freeze_started_at TEXT,
    cancelled_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX idx_subscriptions_owner ON subscriptions(owner_user_id);
CREATE INDEX idx_subscriptions_status ON subscriptions(status);
CREATE INDEX idx_subscriptions_ends_at ON subscriptions(ends_at);
CREATE INDEX idx_subscriptions_home_guild ON subscriptions(home_guild_id);

CREATE TABLE subscription_admins (
    subscription_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    added_by_user_id TEXT NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY (subscription_id, user_id),
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE INDEX idx_subscription_admins_user ON subscription_admins(user_id);

CREATE TABLE tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id TEXT NOT NULL UNIQUE,
    secret_ciphertext BLOB NOT NULL,
    secret_iv BLOB NOT NULL,
    secret_auth_tag BLOB NOT NULL,
    key_version INTEGER NOT NULL,
    secret_fingerprint TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL CHECK (state IN ('available', 'assigned', 'broken', 'disabled', 'revoked', 'rotating')),
    added_by_user_id TEXT NOT NULL,
    added_at TEXT NOT NULL,
    last_validated_at TEXT,
    last_validation_error TEXT,
    notes TEXT,
    rotated_from_token_id INTEGER,
    disabled_at TEXT,
    revoked_at TEXT,
    FOREIGN KEY (rotated_from_token_id) REFERENCES tokens(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE
);

CREATE INDEX idx_tokens_state ON tokens(state);
CREATE INDEX idx_tokens_last_validated_at ON tokens(last_validated_at);

CREATE TABLE bots (
    id TEXT PRIMARY KEY,
    subscription_id TEXT NOT NULL,
    token_id INTEGER NOT NULL UNIQUE,
    discord_client_id TEXT NOT NULL UNIQUE,
    slot_index INTEGER NOT NULL,
    desired_state TEXT NOT NULL DEFAULT 'running' CHECK (desired_state IN ('running', 'stopped', 'retired')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (subscription_id, slot_index),
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    FOREIGN KEY (token_id) REFERENCES tokens(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE
);

CREATE INDEX idx_bots_subscription ON bots(subscription_id);
CREATE INDEX idx_bots_desired_state ON bots(desired_state);
CREATE INDEX idx_bots_discord_client_id ON bots(discord_client_id);

CREATE TABLE bot_profiles (
    bot_id TEXT PRIMARY KEY,
    display_name TEXT,
    avatar_url TEXT,
    banner_url TEXT,
    status_text TEXT,
    activity_type TEXT CHECK (activity_type IN ('PLAYING', 'LISTENING', 'WATCHING', 'COMPETING', 'CUSTOM')),
    activity_text TEXT,
    permanent_voice_channel_id TEXT,
    control_panel_image_url TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (bot_id) REFERENCES bots(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE license_codes (
    code TEXT PRIMARY KEY,
    duration_spec TEXT NOT NULL,
    max_uses INTEGER NOT NULL CHECK (max_uses > 0),
    max_bots_per_use INTEGER NOT NULL CHECK (max_bots_per_use > 0),
    used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0 AND used_count <= max_uses),
    status TEXT NOT NULL CHECK (status IN ('active', 'disabled', 'exhausted', 'revoked')),
    note TEXT,
    created_by_user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT
);

CREATE INDEX idx_license_codes_status ON license_codes(status);
CREATE INDEX idx_license_codes_created_by ON license_codes(created_by_user_id);
CREATE INDEX idx_license_codes_expires_at ON license_codes(expires_at);

CREATE TABLE license_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    redeemed_by_user_id TEXT NOT NULL,
    beneficiary_user_id TEXT NOT NULL,
    subscription_id TEXT,
    operation TEXT NOT NULL CHECK (operation IN ('create_subscription', 'extend_subscription', 'restore_subscription', 'scale_subscription')),
    duration_spec TEXT NOT NULL,
    previous_ends_at TEXT,
    new_ends_at TEXT,
    previous_max_bots INTEGER,
    new_max_bots INTEGER,
    created_at TEXT NOT NULL,
    UNIQUE (code, beneficiary_user_id),
    FOREIGN KEY (code) REFERENCES license_codes(code)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE
);

CREATE INDEX idx_license_usage_subscription ON license_usage(subscription_id);
CREATE INDEX idx_license_usage_beneficiary ON license_usage(beneficiary_user_id);
CREATE INDEX idx_license_usage_created_at ON license_usage(created_at);

CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id TEXT,
    actor_role TEXT CHECK (actor_role IN ('system_owner', 'subscription_owner', 'subscription_admin', 'system')),
    action TEXT NOT NULL,
    target_type TEXT NOT NULL CHECK (target_type IN ('subscription', 'bot', 'token', 'license', 'profile', 'notification', 'system')),
    target_id TEXT,
    subscription_id TEXT,
    bot_id TEXT,
    token_id INTEGER,
    license_code TEXT,
    status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
    summary TEXT NOT NULL,
    details_json TEXT,
    request_id TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,
    FOREIGN KEY (bot_id) REFERENCES bots(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,
    FOREIGN KEY (token_id) REFERENCES tokens(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,
    FOREIGN KEY (license_code) REFERENCES license_codes(code)
        ON DELETE SET NULL
        ON UPDATE CASCADE
);

CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);
CREATE INDEX idx_audit_logs_actor ON audit_logs(actor_user_id);
CREATE INDEX idx_audit_logs_target_type ON audit_logs(target_type);
CREATE INDEX idx_audit_logs_subscription ON audit_logs(subscription_id);
CREATE INDEX idx_audit_logs_bot ON audit_logs(bot_id);
CREATE INDEX idx_audit_logs_status ON audit_logs(status);

CREATE TABLE notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'failed', 'read')),
    subscription_id TEXT,
    bot_id TEXT,
    payload_json TEXT NOT NULL,
    failure_reason TEXT,
    created_at TEXT NOT NULL,
    sent_at TEXT,
    read_at TEXT,
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    FOREIGN KEY (bot_id) REFERENCES bots(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE INDEX idx_notifications_user ON notifications(user_id);
CREATE INDEX idx_notifications_status ON notifications(status);
CREATE INDEX idx_notifications_created_at ON notifications(created_at);
```

### Key design decisions

1. `bots.id` is the stable service identity. `discord_client_id` is the swappable external identity.
2. Token assignment is represented once through `bots.token_id`. `tokens` does not store reverse assignment fields.
3. `bot_profiles` stores only durable customization. Temporary voice channel state is runtime-only.
4. Secrets are never stored in `system_settings`. Tokens are encrypted at rest inside `tokens`.
5. `license_usage` captures actor, beneficiary, target subscription, and operation every time a code is consumed.
6. `audit_logs` is append-only and target-aware so all owner actions can be inspected without reading raw service tables.
7. `notifications` stores delivery state instead of only transient DM attempts.
8. `system_settings` stores non-secret configuration only:
   - owner IDs
   - embed color
   - Ramadan mode flag
   - interaction logger configuration

## Command System Design

### Service ownership

Each command category maps to a service and one transaction boundary.

1. Subscription commands -> `SubscriptionService`
2. Token commands -> `TokenLifecycleService`
3. Bot commands -> `BotOrchestrationService`
4. Profile commands -> `ProfileService`
5. License commands -> `LicenseService`
6. Audit commands -> `AuditQueryService`
7. Notification commands -> `NotificationAdminService`
8. Reset and maintenance commands -> `SystemResetService`
9. Stats commands -> `StatsService`

### Command implementation rules

1. Commands only parse input, resolve actor context, and call services.
2. Services own validation, transactions, audit writes, and notification side effects.
3. Repository classes own SQL.
4. Runtime bot manager owns only in-memory bot lifecycle orchestration.
5. No command file may import `SQLiteService` directly.

### Permission enforcement model

1. System owners
   - source: `system_settings` or env bootstrap
   - capabilities: all `system.*`
2. Subscription owners
   - source: `subscriptions.owner_user_id`
   - capabilities:
     - `subscription.manage`
     - `subscription.profile.manage`
     - `subscription.bot.operate`
3. Subscription admins
   - source: `subscription_admins`
   - capabilities:
     - `subscription.profile.manage`
     - `subscription.bot.operate`
     - selected `subscription.manage` actions except ownership transfer, admin mutation, delete, and resets
4. Dashboard actions must reuse the same capability checks as slash commands.
5. Music command execution remains guild/voice scoped and is separate from owner/admin/system authorization.

### Confirmation model for dangerous commands

1. `delete`, `destroy`, `reset`, `revoke`, `replace`, `swap`, `migrate`, `transfer-owner`
2. Require:
   - confirmation modal or typed string
   - reason text
   - actor capability verification
   - preflight integrity check where applicable
   - post-action audit record

## Final State Description

The completed system state must satisfy all conditions below.

1. Single-process runtime remains:
   - MainController
   - local SubController
   - multiple MusicBot instances
2. SQLite is the only persistence layer.
3. No JSON files participate in runtime reads or writes.
4. No plaintext tokens or API keys exist in:
   - source code
   - SQLite
   - logs
   - dashboard payloads
   - Discord replies
5. Token lifecycle is explicit:
   - add
   - validate
   - assign
   - rotate
   - revoke
   - retire
6. Token assignment is consistent:
   - one bot -> one token
   - one token -> at most one bot
   - unusable token states block bot startup
7. Subscription lifecycle is enforced:
   - expired or cancelled subscriptions cannot start
   - freeze/unfreeze mutates runtime and persistence consistently
8. License flows are consistent:
   - create and extend both record `license_usage`
   - actor and beneficiary identities are distinct and persisted
   - duplicate beneficiary redemption of the same code is blocked
9. Profile updates support explicit `NULL` clears.
10. Multi-bot subscriptions are complete:
   - `max_bots` enforced
   - scale up/down supported
   - bot slots tracked by stable IDs and slot indexes
11. System owners have a complete command surface for subscriptions, tokens, bots, profiles, licenses, stats, audit, notifications, and resets.
12. Every critical action is audited.
13. Integrity checks can detect and report:
   - orphan rows
   - invalid token states
   - broken bot assignments
   - blocked startup conditions
14. Unit tests and integration tests cover core flows.
15. CI blocks regression into JSON fallback, plaintext secret usage, and invalid DB invariants.
