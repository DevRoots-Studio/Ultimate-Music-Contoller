# MUSIC BOT SAAS – CORE TODO ARCHITECTURE

────────────────────────────
1) STOCK / INVENTORY DOMAIN
────────────────────────────

[ ] Ensure bot token model has:
    - id
    - token
    - status (available | assigned | broken | disabled)
    - subscription_id (nullable)

[ ] Refactor !stock add
    - validate token
    - fetch bot info
    - save as available

[ ] Refactor !stock check
    - filter by status

[ ] Refactor !stock refresh
    - revalidate all tokens
    - mark invalid as broken

[ ] Auto-handle broken tokens
    - disable bot runtime
    - notify admin

────────────────────────────
2) SUBSCRIPTION DOMAIN
────────────────────────────

Subscription model must include:
    - id
    - user_id
    - server_id
    - bot_count
    - status (active | frozen | expired | cancelled)
    - expires_at
    - freeze_used (boolean)
    - freeze_started_at (nullable)

[ ] Audit !sub-give
    - allocate available bots
    - create subscription
    - assign bots
    - DM client info

[ ] Audit !sub-rm
    - cancel subscription
    - deallocate bots
    - disable runtime

[ ] Audit !sub-check
    - show status
    - show remaining time
    - show assigned bots

[ ] Implement expiration worker
    - auto-expire
    - auto-disable bots

[ ] Implement freeze system
    - usable once
    - pause timer
    - disable bots
    - resume correctly

[ ] Implement renew logic
    - extend expires_at safely
    - no race conditions

────────────────────────────
3) CODE SYSTEM DOMAIN
────────────────────────────

Code model:
    - code
    - uses
    - used_count
    - time_extension
    - created_by

[ ] /generate-code
[ ] /show-codes
[ ] /delete-code

[ ] Centralize code validation
    - validate remaining uses
    - increment safely (atomic)
    - extend subscription
    - log usage

────────────────────────────
4) CLIENT BOT RUNTIME
────────────────────────────

Bot config must be scoped by:
    - subscription_id
    - bot_id
    - server_id

Config fields:
    - panel_channel
    - owners[]
    - color
    - panel_image
    - prefix

[ ] Refactor settings commands
[ ] Remove JSON-based configs
[ ] Ensure runtime reload on change

────────────────────────────
5) DASHBOARD LAYER
────────────────────────────

[ ] Build API layer
    - subscription endpoints
    - bot management endpoints
    - code endpoints

[ ] Add authentication middleware
[ ] Scope all actions by subscription

Dashboard features:
    [ ] Freeze button
    [ ] Renew via code modal
    [ ] Bot restart
    [ ] Bot profile controls

────────────────────────────
6) SYSTEM HARDENING
────────────────────────────

[ ] Prevent state inconsistencies
[ ] Prevent multi-allocation of same bot
[ ] Ensure time is server-calculated
[ ] Remove scattered subscription logic
[ ] Add logging for critical actions
[ ] Add concurrency protection for renew + freeze
