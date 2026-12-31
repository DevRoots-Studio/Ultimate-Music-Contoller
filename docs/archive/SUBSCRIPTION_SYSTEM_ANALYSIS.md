# Subscription System Analysis & Migration Plan

**Created**: 2026-02-08  
**Purpose**: Analysis of current subscription system and migration plan for multi-bot subscriptions with SQLite database

---

## Table of Contents

1. [Current System Overview](#current-system-overview)
2. [Current Architecture](#current-architecture)
3. [Data Structure Analysis](#data-structure-analysis)
4. [Dependencies & Relationships](#dependencies--relationships)
5. [Identified Issues](#identified-issues)
6. [Proposed New Architecture](#proposed-new-architecture)
7. [Migration Strategy](#migration-strategy)
8. [Implementation Phases](#implementation-phases)

---

## Current System Overview

### Technology Stack

- **Database**: `st.db` (JSON-based wrapper)
- **Storage**: JSON files in `database/data/`
- **Language**: Node.js with ES6 modules
- **Discord Library**: discord.js v14

### Current Flow

1. User redeems a license code
2. System creates ONE subscription for ONE bot
3. Bot profile is created with customization options
4. Token is stored separately for bot authentication
5. Each subscription is independent

---

## Current Architecture

### Manager Components

#### 1. **SubscriptionManager** (`src/MainController/managers/SubscriptionManager.js`)

**Responsibilities**:

- Create/update subscriptions
- Monitor subscription expiration
- Validate subscription status
- Handle subscription lifecycle

**Key Methods**:

- `createSubscription(botId, serverId, ownerId, duration)` - Creates 1:1 bot-to-subscription
- `getSubscription(botId)` - Gets subscription by bot ID
- `getUserSubscriptions(ownerId)` - Gets all subscriptions for a user
- `extendSubscription(botId, additionalDuration)` - Extends specific bot subscription
- `checkSubscription(botId)` - Validates subscription status
- `expireSubscription(botId)` - Marks subscription as expired

**Monitoring**:

- Runs every hour to check for expired subscriptions
- Sends warnings for subscriptions expiring within 7 days

#### 2. **TokenManager** (`src/MainController/managers/TokenManager.js`)

**Responsibilities**:

- Store and manage bot tokens
- Handle token collisions
- Migrate bot data between IDs

**Key Methods**:

- `getToken(botId)` - Retrieves token for bot
- `setToken(botId, token, serverId)` - Stores/updates token
- `migrateBotData(oldBotId, newBotId, newToken)` - Migrates all data

**Current Issue**:

- Tokens are provided by users during redemption
- No token pool/stock management
- Each bot requires manual token input

#### 3. **LicenseManager** (`src/MainController/managers/LicenseManager.js`)

**Responsibilities**:

- Generate license codes
- Validate and redeem codes
- Track code usage

**Key Methods**:

- `createLicense(duration, maxUses, note, createdBy)` - Creates license code
- `validateAndUseLicense(code, userId)` - Redeems code (single use per user)

**Current Limitation**:

- Each code use = one bot creation
- No concept of multi-bot licenses

#### 4. **BotProfileManager** (`src/MainController/managers/BotProfileManager.js`)

**Responsibilities**:

- Manage bot customization
- Update bot appearance and settings
- Handle profile lifecycle

**Key Methods**:

- `updateBotProfile(botId, profileData)` - Updates profile
- `updateBotName/Avatar/Banner/Activity()` - Specific updates
- `getUserBotProfiles(ownerId)` - Gets all profiles for user

**Profile Fields** (per bot):

- `name` - Bot display name
- `avatarUrl` - Avatar URL
- `bannerUrl` - Profile banner
- `activity` - Status text
- `prefix` - Command prefix
- `permChannelId` - Permanent voice channel
- `tempChannelId` - Temporary voice channel

---

## Data Structure Analysis

### Current JSON Structure

#### `subscriptions.json`

```json
{
  "list": [
    {
      "id": "sub_timestamp_botId",
      "botId": "1234567890", // 1:1 Relationship
      "serverId": "1234567890",
      "ownerId": "1234567890",
      "startDate": "ISO string",
      "endDate": "ISO string",
      "duration": "1y",
      "status": "active|expired|suspended",
      "createdAt": "ISO string",
      "updatedAt": "ISO string"
    }
  ],
  "botProfiles": {
    "botId": {
      "botId": "1234567890",
      "name": "Bot Name",
      "avatarUrl": "url",
      "bannerUrl": "url",
      "activity": "status text",
      "prefix": "!",
      "permChannelId": "channelId",
      "tempChannelId": "channelId",
      "createdAt": "ISO string",
      "updatedAt": "ISO string"
    }
  }
}
```

#### `tokens.json`

```json
{
  "list": [
    {
      "botId": "1234567890",
      "token": "bot_token_here",
      "serverId": "1234567890"
    }
  ],
  "stock": [] // Currently unused
}
```

#### `codes.json`

```json
{
  "list": [
    {
      "code": "DevR-XXXXXXXXXXXX",
      "duration": "1y",
      "maxUses": 1,
      "usedCount": 0,
      "note": "optional note",
      "createdAt": "ISO string",
      "createdBy": "userId",
      "status": "active|used|expired|disabled",
      "usedBy": ["userId1", "userId2"],
      "lastUsedAt": "ISO string",
      "lastUsedBy": "userId"
    }
  ]
}
```

---

## Dependencies & Relationships

### Current Dependencies

```
RedeemHandler
    ├── LicenseManager.validateAndUseLicense()
    ├── SubscriptionManager.createSubscription()
    ├── TokenManager.setToken()
    ├── BotProfileManager.updateBotProfile()
    └── SubControllerManager.startBotInServer()

BotProfileManager
    ├── SubscriptionManager.getSubscription()
    └── SubControllerManager.sendProfileUpdate()

SubscriptionManager
    ├── SubControllerManager.stopBotInServer()
    └── NotificationService.notify*()

TokenManager
    ├── SubscriptionManager (for migration)
    └── BotProfileManager (for migration)
```

### Files That Reference Subscriptions

1. `src/MainController/events/interactionCreate/redeemHandler.js`
2. `src/MainController/commands/Public/dashboard.js`
3. `src/MainController/commands/License/redeem.js`
4. All manager files mentioned above

---

## Identified Issues

### 1. **One Bot Per Subscription Problem**

- **Current**: Each redeemed code = 1 bot = 1 subscription
- **Issue**: User with 100 bots needs 100 separate subscriptions
- **Impact**:
  - Difficult to manage multiple bots
  - Cannot update settings for all bots at once
  - Poor user experience for bulk operations

### 2. **No Token Stock System**

- **Current**: Users must provide tokens manually
- **Issue**: No pre-configured token pool
- **Impact**:
  - Every bot creation requires manual token input
  - No automatic token assignment
  - Unused `stock` array in tokens.json

### 3. **Profile Settings Scattered**

- **Current**: Prefix and settings stored per bot in profile
- **Issue**: Cannot set prefix for all bots in subscription
- **Impact**:
  - Updating 100 bots requires 100 individual updates
  - No shared configuration concept

### 4. **JSON Database Limitations**

- **Current**: Using JSON files via st.db
- **Issues**:
  - Not optimized for queries
  - No relationships/foreign keys
  - Difficult to maintain data integrity
  - Poor performance with many records
  - No transactions

### 5. **License System Inflexibility**

- **Current**: One code use = one bot
- **Issue**: Cannot support multi-bot licenses
- **Impact**:
  - User needs to redeem multiple codes for multiple bots
  - No concept of "subscription allows X bots"

---

## Proposed New Architecture

### New Concept: Multi-Bot Subscriptions

#### Key Changes

1. **Subscription → Multiple Bots** (1:N relationship)
2. **Token Stock System** (pre-configured tokens)
3. **Shared Settings** (prefix, admins at subscription level)
4. **Individual Profiles** (avatar, name, activity per bot)
5. **SQLite Database** (proper relational database)

### New Relationships

```
Subscription (1) ←→ (N) Bots
Subscription (1) ←→ (1) Settings (prefix, admins)
Bot (1) ←→ (1) Profile (name, avatar, status)
Bot (1) ←→ (1) Token (from stock)
License (1) → allows (N) bots per redemption
```

---

## New Database Schema (SQLite)

### Tables

#### **1. subscriptions**

```sql
CREATE TABLE subscriptions (
    id TEXT PRIMARY KEY,                    -- sub_timestamp_ownerId
    owner_id TEXT NOT NULL,                 -- Discord user ID
    server_id TEXT NOT NULL,                -- Discord server ID
    max_bots INTEGER NOT NULL DEFAULT 1,    -- Maximum bots allowed
    start_date TEXT NOT NULL,               -- ISO timestamp
    end_date TEXT NOT NULL,                 -- ISO timestamp
    duration TEXT NOT NULL,                 -- e.g., "1y", "1mo"
    status TEXT NOT NULL DEFAULT 'active',  -- active, expired, suspended
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,

    -- Shared settings (apply to all bots in subscription)
    prefix TEXT DEFAULT '',                 -- Command prefix for all bots

    INDEX idx_owner (owner_id),
    INDEX idx_server (server_id),
    INDEX idx_status (status)
);
```

#### **2. subscription_admins**

```sql
CREATE TABLE subscription_admins (
    subscription_id TEXT NOT NULL,
    user_id TEXT NOT NULL,                  -- Discord user ID
    added_at TEXT NOT NULL,
    added_by TEXT NOT NULL,

    PRIMARY KEY (subscription_id, user_id),
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE
);
```

#### **3. bots**

```sql
CREATE TABLE bots (
    bot_id TEXT PRIMARY KEY,                -- Discord bot client ID
    subscription_id TEXT NOT NULL,          -- FK to subscriptions
    token_id INTEGER,                       -- FK to tokens
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,

    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE,
    FOREIGN KEY (token_id) REFERENCES tokens(id) ON DELETE SET NULL
);
```

#### **4. bot_profiles**

```sql
CREATE TABLE bot_profiles (
    bot_id TEXT PRIMARY KEY,
    name TEXT DEFAULT 'Music Bot',
    avatar_url TEXT,
    banner_url TEXT,
    status_text TEXT,                       -- Custom status
    activity TEXT,                          -- Playing/Listening/Watching
    perm_channel_id TEXT,                   -- Permanent voice channel
    temp_channel_id TEXT,                   -- Temporary voice channel
    control_panel_image_url TEXT,           -- Custom control panel
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,

    FOREIGN KEY (bot_id) REFERENCES bots(bot_id) ON DELETE CASCADE
);
```

#### **5. tokens**

```sql
CREATE TABLE tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id TEXT UNIQUE NOT NULL,         -- Bot client ID
    token TEXT NOT NULL,                    -- Bot token
    is_used BOOLEAN DEFAULT 0,              -- 0 = available, 1 = in use
    used_by_bot_id TEXT,                    -- Which bot is using it
    added_at TEXT NOT NULL,
    added_by TEXT NOT NULL,                 -- Who added this token
    notes TEXT,

    INDEX idx_is_used (is_used),
    FOREIGN KEY (used_by_bot_id) REFERENCES bots(bot_id) ON DELETE SET NULL
);
```

#### **6. license_codes**

```sql
CREATE TABLE license_codes (
    code TEXT PRIMARY KEY,
    duration TEXT NOT NULL,                 -- e.g., "1y", "1mo"
    max_uses INTEGER NOT NULL DEFAULT 1,
    max_bots_per_use INTEGER NOT NULL DEFAULT 1,  -- NEW: bots per redemption
    used_count INTEGER DEFAULT 0,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'active',  -- active, used, expired, disabled
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL,

    INDEX idx_status (status)
);
```

#### **7. license_usage**

```sql
CREATE TABLE license_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    user_id TEXT NOT NULL,
    subscription_id TEXT NOT NULL,
    redeemed_at TEXT NOT NULL,

    FOREIGN KEY (code) REFERENCES license_codes(code),
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id),
    INDEX idx_code (code),
    INDEX idx_user (user_id)
);
```

#### **8. config**

```sql
CREATE TABLE config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
```

#### **9. logs**

```sql
CREATE TABLE logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    level TEXT NOT NULL,                    -- debug, info, warn, error
    component TEXT NOT NULL,
    message TEXT NOT NULL,
    data TEXT,                              -- JSON string for additional data

    INDEX idx_timestamp (timestamp),
    INDEX idx_level (level),
    INDEX idx_component (component)
);
```

---

## Migration Strategy

### Phase 1: Database Setup

1. Install `better-sqlite3` package
2. Create new DatabaseService for SQLite
3. Keep st.db service for backward compatibility during migration
4. Create all tables with proper indexes and foreign keys

### Phase 2: Token Stock System

1. Create token management commands (owner-only)
2. Implement token validation and verification
3. Add token stock monitoring
4. Build token auto-assignment logic

### Phase 3: Update Core Managers

1. **SubscriptionManager**:
   - Support multi-bot subscriptions
   - New method: `addBotToSubscription()`
   - Update monitoring for subscription-level checks
2. **TokenManager**:
   - Implement stock management
   - Auto-assign from available pool
   - Mark tokens as used/unused
3. **LicenseManager**:
   - Support `max_bots_per_use` field
   - Track redemptions in new table
4. **BotProfileManager**:
   - Keep individual profile logic
   - Reference subscription for shared settings

### Phase 4: Update Redemption Flow

1. Modify `redeemHandler.js`:
   - Check if user has existing subscription
   - Allow adding bots to existing subscription
   - Auto-assign tokens from stock
   - Handle multi-bot creation in single redemption

### Phase 5: Shared Settings Management

1. Create new commands:
   - `/subscription settings` - View subscription settings
   - `/subscription prefix <prefix>` - Set prefix for all bots
   - `/subscription admin add <user>` - Add admin to subscription
   - `/subscription admin remove <user>` - Remove admin

### Phase 6: Data Migration

1. Create migration script
2. Read existing JSON data
3. Transform to new schema
4. Validate integrity
5. Backup old data
6. Switch to SQLite

### Phase 7: Testing & Validation

1. Test multi-bot creation
2. Test shared settings updates
3. Test token stock system
4. Test admin permissions
5. Performance testing

---

## Implementation Phases

### Phase 1: Database Infrastructure (Priority: CRITICAL)

**Files to Create**:

- `src/shared/database/SQLiteService.js`
- `src/shared/database/migrations/001_initial_schema.sql`
- `src/shared/database/migrations/migrate.js`

**Files to Modify**:

- `package.json` - Add `better-sqlite3`

**Estimated Time**: 4-6 hours

### Phase 2: Token Stock System (Priority: HIGH)

**Files to Create**:

- `src/MainController/commands/Owner/tokens.js`
- `src/MainController/services/TokenStockService.js`

**Files to Modify**:

- `src/MainController/managers/TokenManager.js`

**Estimated Time**: 6-8 hours

### Phase 3: Multi-Bot Subscriptions (Priority: CRITICAL)

**Files to Modify**:

- `src/MainController/managers/SubscriptionManager.js`
- `src/MainController/managers/LicenseManager.js`
- `src/MainController/events/interactionCreate/redeemHandler.js`

**New Methods**:

- `SubscriptionManager.addBotToSubscription()`
- `SubscriptionManager.removeBotFromSubscription()`
- `SubscriptionManager.getSubscriptionBots()`

**Estimated Time**: 8-10 hours

### Phase 4: Shared Settings (Priority: MEDIUM)

**Files to Create**:

- `src/MainController/managers/SubscriptionSettingsManager.js`
- `src/MainController/commands/Subscription/settings.js`
- `src/MainController/commands/Subscription/prefix.js`
- `src/MainController/commands/Subscription/admins.js`

**Estimated Time**: 6-8 hours

### Phase 5: Data Migration (Priority: HIGH)

**Files to Create**:

- `src/shared/database/migrations/migrate_from_json.js`
- `scripts/backup_json_data.js`

**Estimated Time**: 4-6 hours

### Phase 6: Owner Token Commands (Priority: MEDIUM)

**Commands to Create**:

- `/owner tokens add` - Add token to stock
- `/owner tokens list` - List all tokens
- `/owner tokens test` - Test if token works
- `/owner tokens remove` - Remove token from stock
- `/owner tokens refresh` - Refresh all tokens

**Estimated Time**: 4-6 hours

---

## Total Estimated Time

**36-44 hours** of development work

---

## Risks & Mitigation

### Risk 1: Data Loss During Migration

**Mitigation**:

- Full JSON backup before migration
- Test migration on copy first
- Validation checks after migration
- Rollback plan

### Risk 2: Token Stock Depletion

**Mitigation**:

- Low stock warnings
- Owner notifications
- Queue system for pending bot creations
- Admin dashboard for stock monitoring

### Risk 3: Breaking Existing Functionality

**Mitigation**:

- Backward compatibility layer
- Gradual rollout
- Feature flags
- Extensive testing

### Risk 4: Performance Issues

**Mitigation**:

- Proper indexing
- Query optimization
- Connection pooling
- Caching layer for frequent reads

---

## Next Steps

1. ✅ Review and approve this analysis
2. ⏳ Install SQLite dependencies
3. ⏳ Create database schema
4. ⏳ Implement token stock system
5. ⏳ Update subscription managers
6. ⏳ Create new commands
7. ⏳ Test thoroughly
8. ⏳ Migrate data
9. ⏳ Deploy

---

**Document Version**: 1.0  
**Last Updated**: 2026-02-08  
**Author**: Development Team
