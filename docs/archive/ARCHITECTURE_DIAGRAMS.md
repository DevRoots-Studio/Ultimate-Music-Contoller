# Architecture Diagrams

## Current Architecture (Before Migration)

```
┌─────────────────────────────────────────────────────────────────┐
│                         USER REDEEMS CODE                        │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                      LicenseManager                              │
│  ┌────────────────────────────────────────────────────────┐    │
│  │ validateAndUseLicense(code, userId)                     │    │
│  │  - Check if code exists                                 │    │
│  │  - Check if user already used it                        │    │
│  │  - Mark code as used                                    │    │
│  │  - Return duration                                      │    │
│  └────────────────────────────────────────────────────────┘    │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                   SubscriptionManager                            │
│  ┌────────────────────────────────────────────────────────┐    │
│  │ createSubscription(botId, serverId, ownerId, duration)  │    │
│  │  - Create ONE subscription for ONE bot                  │    │
│  │  - 1:1 relationship (botId is unique)                   │    │
│  └────────────────────────────────────────────────────────┘    │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                       TokenManager                               │
│  ┌────────────────────────────────────────────────────────┐    │
│  │ setToken(botId, token, serverId)                        │    │
│  │  - User provides token manually                         │    │
│  │  - Store token for this specific bot                    │    │
│  │  - No token stock concept                               │    │
│  └────────────────────────────────────────────────────────┘    │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                    BotProfileManager                             │
│  ┌────────────────────────────────────────────────────────┐    │
│  │ updateBotProfile(botId, profileData)                    │    │
│  │  - Create profile with default settings                 │    │
│  │  - Includes: name, avatar, activity, PREFIX             │    │
│  │  - Each bot has its own prefix!                         │    │
│  └────────────────────────────────────────────────────────┘    │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                         Bot Started                              │
└─────────────────────────────────────────────────────────────────┘

PROBLEM: To create 5 bots, user must:
  - Redeem 5 codes
  - Provide 5 tokens manually
  - Each bot has separate subscription
  - To change prefix: update 5 bot profiles individually!
```

---

## Current Data Relationships

```
subscriptions.json
  ├── list[]
  │     ├── Subscription 1 (botId: 123)  ←──┐
  │     ├── Subscription 2 (botId: 456)  ←──┼── 1:1 Relationship
  │     └── Subscription 3 (botId: 789)  ←──┤
  │                                          │
  └── botProfiles{}                          │
        ├── "123": { prefix: "!" }  ─────────┘
        ├── "456": { prefix: ">" }  ─────────┐
        └── "789": { prefix: "$" }  ─────────┤
                                              │
tokens.json                                   │
  ├── list[]                                  │
  │     ├── { botId: "123", token: "..." }  ─┘
  │     ├── { botId: "456", token: "..." }  ──┐
  │     └── { botId: "789", token: "..." }  ──┤
  │                                            │
  └── stock[] ← EMPTY (unused)                │
                                               │
codes.json                                     │
  └── list[]                                   │
        ├── Code A (used by user for bot 123) ─┘
        ├── Code B (used by user for bot 456) ──┐
        └── Code C (used by user for bot 789) ──┘

Each code = 1 bot = 1 subscription = 1 profile = 1 token
```

---

## Proposed New Architecture (After Migration)

```
┌─────────────────────────────────────────────────────────────────┐
│                    USER REDEEMS CODE (NEW)                       │
│                  (Code allows 5 bots)                            │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                   LicenseManager (UPDATED)                       │
│  ┌────────────────────────────────────────────────────────┐    │
│  │ validateAndUseLicense(code, userId)                     │    │
│  │  - Check code validity                                  │    │
│  │  - Return: { duration: "1y", maxBots: 5 } ← NEW!       │    │
│  └────────────────────────────────────────────────────────┘    │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                SubscriptionManager (UPDATED)                     │
│  ┌────────────────────────────────────────────────────────┐    │
│  │ createSubscription(ownerId, serverId, duration, maxBots)│    │
│  │  - Create ONE subscription for MULTIPLE bots            │    │
│  │  - Stores shared settings (prefix, admins)              │    │
│  │  - maxBots = 5 (from license)                           │    │
│  └────────────────────────────────────────────────────────┘    │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
          ┌──────────────────┴──────────────────┐
          │                                     │
          ▼                                     ▼
┌──────────────────────┐            ┌──────────────────────┐
│   Bot Creation Loop  │            │  TokenStockService   │
│   (Create 5 bots)    │◄───────────│  (NEW!)              │
└──────────┬───────────┘            │  - Pick unused token │
           │                        │  - Mark as used      │
           │                        │  - Associate with bot│
           │                        └──────────────────────┘
           ▼
┌─────────────────────────────────────────────────────────────────┐
│              For Each Bot (1 to 5):                              │
│                                                                   │
│  1. Get token from stock (auto-assigned)                         │
│  2. Create bot record (links to subscription)                    │
│  3. Create bot profile (name, avatar, activity)                  │
│  4. Start bot                                                    │
│                                                                   │
│  Shared Settings (from subscription):                            │
│    - prefix (applies to all 5 bots)                              │
│    - admins (applies to all 5 bots)                              │
│                                                                   │
│  Individual Settings (per bot profile):                          │
│    - name                                                        │
│    - avatar                                                      │
│    - status/activity                                             │
│    - banner                                                      │
└─────────────────────────────────────────────────────────────────┘

SOLUTION: To create 5 bots, user must:
  ✅ Redeem 1 code
  ✅ Tokens auto-assigned from stock
  ✅ All bots share ONE subscription
  ✅ To change prefix: update subscription once, affects all 5 bots!
```

---

## New Database Schema Relationships

```
┌─────────────────────────────────────────────────────────────────┐
│                       subscriptions                              │
│  ┌────────────────────────────────────────────────────────┐    │
│  │ id: "sub_001"                                           │    │
│  │ owner_id: "user123"                                     │    │
│  │ max_bots: 5                                             │    │
│  │ prefix: "!"          ← SHARED SETTING                   │    │
│  │ status: "active"                                        │    │
│  │ end_date: "2027-01-01"                                  │    │
│  └────────────────────────────────────────────────────────┘    │
└───────────────────┬─────────────────────────────────────────────┘
                    │
                    │  1:N Relationship
                    │
        ┌───────────┼───────────┬───────────┬───────────┐
        │           │           │           │           │
        ▼           ▼           ▼           ▼           ▼
┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐
│  Bot 1   │  │  Bot 2   │  │  Bot 3   │  │  Bot 4   │  │  Bot 5   │
│          │  │          │  │          │  │          │  │          │
│ bot_id:  │  │ bot_id:  │  │ bot_id:  │  │ bot_id:  │  │ bot_id:  │
│ "111"    │  │ "222"    │  │ "333"    │  │ "444"    │  │ "555"    │
│          │  │          │  │          │  │          │  │          │
│ sub_id:  │  │ sub_id:  │  │ sub_id:  │  │ sub_id:  │  │ sub_id:  │
│ "sub_001"│  │ "sub_001"│  │ "sub_001"│  │ "sub_001"│  │ "sub_001"│
│          │  │          │  │          │  │          │  │          │
│ token_id:│  │ token_id:│  │ token_id:│  │ token_id:│  │ token_id:│
│ 1        │  │ 2        │  │ 3        │  │ 4        │  │ 5        │
└────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘
     │            │            │            │            │
     │ 1:1        │ 1:1        │ 1:1        │ 1:1        │ 1:1
     │            │            │            │            │
     ▼            ▼            ▼            ▼            ▼
┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐
│Profile 1 │  │Profile 2 │  │Profile 3 │  │Profile 4 │  │Profile 5 │
│          │  │          │  │          │  │          │  │          │
│ name:    │  │ name:    │  │ name:    │  │ name:    │  │ name:    │
│ "Music1" │  │ "Music2" │  │ "Music3" │  │ "Music4" │  │ "Music5" │
│          │  │          │  │          │  │          │  │          │
│ avatar:  │  │ avatar:  │  │ avatar:  │  │ avatar:  │  │ avatar:  │
│ "url1"   │  │ "url2"   │  │ "url3"   │  │ "url4"   │  │ "url5"   │
│          │  │          │  │          │  │          │  │          │
│ activity:│  │ activity:│  │ activity:│  │ activity:│  │ activity:│
│ "Music"  │  │ "Vibes"  │  │ "Beats"  │  │ "Party"  │  │ "Chill"  │
└──────────┘  └──────────┘  └──────────┘  └──────────┘  └──────────┘

     ▲            ▲            ▲            ▲            ▲
     │            │            │            │            │
     └────────────┴────────────┴────────────┴────────────┘
                              │
                              │ All bots get tokens from:
                              ▼
                    ┌───────────────────┐
                    │   Token Stock     │
                    ├───────────────────┤
                    │ Token 1 [USED]    │
                    │ Token 2 [USED]    │
                    │ Token 3 [USED]    │
                    │ Token 4 [USED]    │
                    │ Token 5 [USED]    │
                    │ Token 6 [FREE]←── │ Ready for next bot
                    │ Token 7 [FREE]    │
                    └───────────────────┘
```

---

## Shared vs Individual Settings

```
┌─────────────────────────────────────────────────────────────────┐
│                        SUBSCRIPTION                              │
│                     (affects ALL bots)                           │
│                                                                   │
│  ┌────────────────────────────────────────────────────────┐    │
│  │  SHARED SETTINGS:                                       │    │
│  │  • prefix: "!"                                          │    │
│  │  • admins: ["user1", "user2", "user3"]                  │    │
│  │  • max_bots: 5                                          │    │
│  │  • subscription status                                  │    │
│  │  • expiration date                                      │    │
│  └────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
                             │
                             │ Applied to all bots:
                             ▼
        ┌────────────────────┴────────────────────┐
        │                                         │
        ▼                                         ▼
┌──────────────────┐                    ┌──────────────────┐
│   Bot 1 Profile  │                    │   Bot 2 Profile  │
│                  │                    │                  │
│  INDIVIDUAL:     │                    │  INDIVIDUAL:     │
│  • name: "Chill" │                    │  • name: "Party" │
│  • avatar: url1  │                    │  • avatar: url2  │
│  • activity: ... │                    │  • activity: ... │
│  • status: ...   │                    │  • status: ...   │
│  • banner: ...   │                    │  • banner: ...   │
│  • channels: ... │                    │  • channels: ... │
│                  │                    │                  │
│  INHERITED:      │                    │  INHERITED:      │
│  • prefix: "!"   │◄───────────────────│  • prefix: "!"   │
│  • admins: [...]│                     │  • admins: [...]│
└──────────────────┘                    └──────────────────┘

To update prefix for ALL bots:
  /subscription prefix !new
    → Updates subscription.prefix
    → Automatically applies to Bot 1, Bot 2, ..., Bot N

To update name for ONE bot:
  /bot profile name "Chill Vibes"
    → Updates only that bot's profile
    → Other bots unaffected
```

---

## Token Stock Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                   OWNER ADDS TOKENS TO STOCK                     │
│                                                                   │
│  Command: /owner tokens add                                      │
│    - Validates token works                                       │
│    - Extracts client ID                                          │
│    - Stores in database                                          │
│    - Marks as available (is_used = 0)                            │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                         TOKEN STOCK                              │
│                                                                   │
│  id │ client_id │   token    │ is_used │ used_by_bot_id         │
│  ───┼───────────┼────────────┼─────────┼────────────────        │
│  1  │ 123456789 │ MTQ1Nj...  │    0    │ NULL         ← Free   │
│  2  │ 234567890 │ MTQxOT...  │    0    │ NULL         ← Free   │
│  3  │ 345678901 │ MTQxND...  │    1    │ bot_111      ← In use │
│  4  │ 456789012 │ MTQxOT...  │    1    │ bot_222      ← In use │
│  5  │ 567890123 │ MTQ2Nz...  │    0    │ NULL         ← Free   │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                   USER CREATES NEW BOT                           │
│                                                                   │
│  1. System queries: SELECT * FROM tokens                         │
│                     WHERE is_used = 0 LIMIT 1                    │
│                                                                   │
│  2. Gets Token ID 1 (client_id: 123456789)                       │
│                                                                   │
│  3. Updates: UPDATE tokens                                       │
│              SET is_used = 1, used_by_bot_id = 'bot_333'         │
│              WHERE id = 1                                        │
│                                                                   │
│  4. Creates bot with this token                                  │
└─────────────────────────────────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│              BOT DELETED / SUBSCRIPTION EXPIRED                  │
│                                                                   │
│  1. Delete bot record                                            │
│                                                                   │
│  2. Token automatically freed:                                   │
│     UPDATE tokens                                                │
│     SET is_used = 0, used_by_bot_id = NULL                       │
│     WHERE used_by_bot_id = 'bot_333'                             │
│                                                                   │
│  3. Token back in pool for reuse                                 │
└─────────────────────────────────────────────────────────────────┘

Benefits:
  • No manual token entry
  • Automatic token recycling
  • Easy monitoring of available tokens
  • Owner gets alerts when stock is low
```

---

## Redeem Flow Comparison

### OLD FLOW (Current)

```
User: /redeem CODE123
  │
  ├─► Shows modal: "Enter Bot Token"
  │   User types token manually
  │
  ├─► Validates code
  ├─► Creates 1 subscription for 1 bot
  ├─► Saves token user provided
  └─► Creates profile with individual prefix

To create 5 bots → Repeat 5 times!
```

### NEW FLOW (Proposed)

```
User: /redeem CODE456

Check: Does user have active subscription?
  │
  ├─► NO subscription exists
  │     │
  │     ├─► Create NEW subscription
  │     │   - owner_id: user
  │     │   - max_bots: 5 (from code)
  │     │   - prefix: "" (default)
  │     │
  │     └─► Ask: "How many bots to create?" (1-5)
  │         User selects: 3
  │
  └─► YES subscription exists
        │
        └─► Extend subscription by code duration
            Ask: "Add how many more bots?" (up to remaining limit)
            User selects: 2


Then for each bot:
  ┌─► Get free token from stock
  ├─► Create bot record (links to subscription)
  ├─► Create default profile (name, avatar)
  ├─► Start bot
  └─► Next bot...

Result:
  ✅ Created 3 bots with 1 code redemption
  ✅ All share same subscription
  ✅ All inherit prefix from subscription
  ✅ Tokens auto-assigned from stock
  ✅ User can add 2 more bots later (max_bots: 5)
```

---

## Admin & Permissions Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                    Subscription Hierarchy                        │
└─────────────────────────────────────────────────────────────────┘

Owner (Full Control)
  │
  ├─► Can manage subscription settings
  ├─► Can add/remove admins
  ├─► Can create/delete bots
  └─► Can modify all bot profiles

Admins (Delegated Control)
  │
  ├─► Can modify bot profiles (names, avatars)
  ├─► Can update shared settings (prefix)
  ├─► CANNOT add/remove other admins
  └─► CANNOT delete subscription

Example:
  User "Alice" owns subscription with 10 bots
    │
    ├─► Adds "Bob" as admin
    │     Bob can now:
    │     • Change bot names/avatars
    │     • Update prefix for all bots
    │     • Manage bot channels
    │
    └─► Adds "Charlie" as admin
          Charlie can now do the same

  Alice: /subscription admin add @Bob
    → Bob added to subscription_admins table
    → Bob can now use /bot commands
    → Bob can use /subscription prefix
    → Bob CANNOT use /subscription admin add
```

---

## Migration Process

```
┌─────────────────────────────────────────────────────────────────┐
│              STEP 1: BACKUP CURRENT DATA                         │
└─────────────────────────────────────────────────────────────────┘
  Copy all JSON files to backup directory
  database/data/ → database/backup_TIMESTAMP/


┌─────────────────────────────────────────────────────────────────┐
│           STEP 2: CREATE SQLITE DATABASE                         │
└─────────────────────────────────────────────────────────────────┘
  Run migration: 001_initial_schema.sql
  Creates all tables with proper indexes


┌─────────────────────────────────────────────────────────────────┐
│             STEP 3: TRANSFORM & MIGRATE DATA                     │
└─────────────────────────────────────────────────────────────────┘

  For each subscription in subscriptions.json:
    ┌─────────────────────────────────────────┐
    │ OLD:                                     │
    │ {                                        │
    │   "id": "sub_xxx_BOT_123",              │
    │   "botId": "123",                        │
    │   "ownerId": "user1",                    │
    │   "serverId": "server1"                  │
    │ }                                        │
    └─────────────────────────────────────────┘
                    │
                    ▼ TRANSFORM
    ┌─────────────────────────────────────────┐
    │ NEW:                                     │
    │ Subscription:                            │
    │   id: "sub_timestamp_user1"              │
    │   owner_id: "user1"                      │
    │   max_bots: 1                            │
    │   prefix: (from profile if exists)       │
    │                                          │
    │ Bot:                                     │
    │   bot_id: "123"                          │
    │   subscription_id: "sub_timestamp_user1" │
    │                                          │
    │ Token:                                   │
    │   client_id: "123"                       │
    │   is_used: 1                             │
    │   used_by_bot_id: "123"                  │
    └─────────────────────────────────────────┘


┌─────────────────────────────────────────────────────────────────┐
│              STEP 4: VALIDATION                                  │
└─────────────────────────────────────────────────────────────────┘
  • Count records match
  • All bots have subscriptions
  • All tokens preserved
  • All profiles migrated


┌─────────────────────────────────────────────────────────────────┐
│           STEP 5: SWITCH TO SQLITE                               │
└─────────────────────────────────────────────────────────────────┘
  • Update DatabaseService to use SQLite
  • Keep JSON as fallback
  • Monitor for issues
```

---

**Last Updated**: 2026-02-08  
**Version**: 1.0
