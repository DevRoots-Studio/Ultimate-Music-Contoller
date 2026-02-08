# Implementation Roadmap - Multi-Bot Subscription System

This document provides a step-by-step implementation guide for migrating from the current single-bot subscription system to a multi-bot subscription system with SQLite database.

---

## Table of Contents

1. [Pre-Implementation Checklist](#pre-implementation-checklist)
2. [Phase-by-Phase Implementation](#phase-by-phase-implementation)
3. [Detailed File Changes](#detailed-file-changes)
4. [Testing Strategy](#testing-strategy)
5. [Deployment Plan](#deployment-plan)

---

## Pre-Implementation Checklist

### ✅ Prerequisites

- [ ] Backup all current JSON database files
- [ ] Document current subscription count
- [ ] List all active bot IDs
- [ ] Verify Node.js version compatibility (>=18.x)
- [ ] Install required dependencies
- [ ] Create test server for validation

### 📦 Dependencies to Install

```bash
npm install better-sqlite3
npm install uuid  # For generating unique IDs
```

### 📁 Directory Structure to Create

```
database/
  ├── data/              # Existing JSON files
  ├── backup/            # JSON backups before migration
  ├── sqlite/            # New SQLite database
  │   └── main.db
  └── migrations/        # SQL migration files
      ├── 001_initial_schema.sql
      └── 002_migrate_from_json.js

src/
  └── shared/
      └── database/
          ├── DatabaseService.js      # Existing (st.db)
          ├── SQLiteService.js        # NEW
          └── migrations/
              └── migrate.js          # NEW
```

---

## Phase-by-Phase Implementation

---

### **PHASE 1: Database Infrastructure Setup**

**Priority**: 🔴 CRITICAL  
**Estimated Time**: 4-6 hours  
**Status**: ⏳ Pending

#### Goals

- Install SQLite3 package
- Create database service wrapper
- Define database schema
- Create migration scripts

#### Tasks

##### 1.1 Install Dependencies

```bash
npm install better-sqlite3 --save
```

##### 1.2 Create SQLite Service

**File**: `src/shared/database/SQLiteService.js`

Key Features:

- Connection management
- Query helpers
- Transaction support
- Error handling
- Migration runner

##### 1.3 Create Initial Schema

**File**: `database/migrations/001_initial_schema.sql`

Tables to create:

1. `subscriptions`
2. `subscription_admins`
3. `bots`
4. `bot_profiles`
5. `tokens`
6. `license_codes`
7. `license_usage`
8. `config`
9. `logs`

##### 1.4 Create Migration Runner

**File**: `src/shared/database/migrations/migrate.js`

Functions:

- `runMigrations()` - Execute SQL files in order
- `checkMigrationStatus()` - Track completed migrations
- `rollback()` - Undo last migration (if possible)

#### Deliverables

- ✅ SQLite database created at `database/sqlite/main.db`
- ✅ All tables created with proper indexes
- ✅ Migration tracking system implemented
- ✅ Connection pooling configured

#### Testing

```javascript
// Test database connection
const db = new SQLiteService();
db.initialize();
console.log("Connected:", db.isConnected());

// Test table creation
const tables = db.getTables();
console.log("Tables:", tables); // Should show all 9 tables
```

---

### **PHASE 2: Token Stock System**

**Priority**: 🔴 HIGH  
**Estimated Time**: 6-8 hours  
**Status**: ⏳ Pending

#### Goals

- Implement token stock management
- Create owner commands for token CRUD
- Auto-assign tokens to new bots
- Token validation and verification

#### Tasks

##### 2.1 Update TokenManager

**File**: `src/MainController/managers/TokenManager.js`

New Methods:

```javascript
// Stock Management
async addTokenToStock(clientId, token, notes, addedBy)
async getAvailableToken()
async markTokenAsUsed(tokenId, botId)
async markTokenAsUnused(tokenId)
async getStockStatus()  // { total, used, available }

// Validation
async validateToken(token)  // Check if token is valid with Discord
async refreshTokens()       // Refresh all tokens to verify they work
```

##### 2.2 Create Token Stock Service

**File**: `src/MainController/services/TokenStockService.js`

Features:

- Monitor token stock levels
- Alert owners when stock is low (<5 tokens)
- Automatic token health checks
- Token rotation for fairness

##### 2.3 Create Owner Commands

**File**: `src/MainController/commands/Owner/tokens-add.js`

```javascript
Command: /owner tokens add
- Shows modal to input token
- Validates token with Discord API
- Extracts client ID
- Adds to stock database
- Shows success message
```

**File**: `src/MainController/commands/Owner/tokens-list.js`

```javascript
Command: /owner tokens list [filter]
- Shows paginated list of all tokens
- Filter: all | used | available
- Shows: ID, Client ID, Status, Used By Bot
```

**File**: `src/MainController/commands/Owner/tokens-remove.js`

```javascript
Command: /owner tokens remove <client_id>
- Confirms token is not in use
- Removes from database
- Shows confirmation
```

**File**: `src/MainController/commands/Owner/tokens-test.js`

```javascript
Command: /owner tokens test [client_id]
- Tests specific token OR all tokens
- Verifies connection to Discord
- Shows results (✅ Valid / ❌ Invalid)
```

**File**: `src/MainController/commands/Owner/tokens-refresh.js`

```javascript
Command: /owner tokens refresh
- Tests all tokens in stock
- Marks invalid tokens
- Shows report of token health
```

##### 2.4 Low Stock Alert System

Implement notification when available tokens < 5:

- Send DM to owners
- Log warning message
- Display in dashboard

#### Deliverables

- ✅ Token stock database populated
- ✅ Owner can add/remove/test tokens
- ✅ Auto-assignment working
- ✅ Low stock alerts functional

#### Testing

```javascript
// Test token addition
/owner tokens add
// Enter valid token
// Verify it appears in database

// Test auto-assignment
// Create new bot
// Verify token automatically assigned
// Check token marked as used

// Test low stock alert
// Reduce available tokens to 3
// Verify owner receives notification
```

---

### **PHASE 3: Multi-Bot Subscription System**

**Priority**: 🔴 CRITICAL  
**Estimated Time**: 8-10 hours  
**Status**: ⏳ Pending

#### Goals

- Update SubscriptionManager for multi-bot support
- Modify LicenseManager for multi-bot codes
- Update redemption flow
- Handle bot limits

#### Tasks

##### 3.1 Update LicenseManager

**File**: `src/MainController/managers/LicenseManager.js`

Schema Change:

```javascript
// Add to license_codes table
max_bots_per_use: INTEGER DEFAULT 1
```

New Methods:

```javascript
async createLicense(duration, maxUses, maxBotsPerUse, note, createdBy)
// Example: duration="1y", maxUses=1, maxBotsPerUse=10
//  → User can redeem once and create up to 10 bots
```

##### 3.2 Update SubscriptionManager

**File**: `src/MainController/managers/SubscriptionManager.js`

**BREAKING CHANGES**:

```javascript
// OLD: createSubscription(botId, serverId, ownerId, duration)
// NEW: createSubscription(ownerId, serverId, duration, maxBots)
```

New Methods:

```javascript
async createSubscription(ownerId, serverId, duration, maxBots)
async addBotToSubscription(subscriptionId, botId, tokenId)
async removeBotFromSubscription(botId)
async getSubscriptionBots(subscriptionId)
async canAddMoreBots(subscriptionId)  // Check if under max_bots limit
async getBotsCount(subscriptionId)
```

Update Existing Methods:

```javascript
// Change from botId-based to subscriptionId-based
async getSubscription(subscriptionId)  // Changed parameter
async getUserSubscriptions(ownerId)    // Now returns subscriptions, not bot lists
async extendSubscription(subscriptionId, additionalDuration)  // Changed parameter
```

##### 3.3 Update Redeem Handler

**File**: `src/MainController/events/interactionCreate/redeemHandler.js`

**NEW FLOW**:

```javascript
1. User: /redeem CODE

2. Check: Does user already have a subscription?

   IF NO:
     a. Create new subscription
     b. Ask: "How many bots? (1-maxBots)"
     c. Create that many bots
     d. Auto-assign tokens from stock

   IF YES:
     a. Check if subscription has room for more bots
     b. Extend subscription duration
     c. Ask: "Add how many more bots? (0-remaining)"
     d. Create additional bots if requested

3. For each bot to create:
   a. Get available token from stock
   b. Create bot record
   c. Create default profile
   d. Link bot to subscription
   e. Start bot

4. Show summary: "Created X bots, all using subscription SUB_ID"
```

##### 3.4 Update BotProfileManager

**File**: `src/MainController/managers/BotProfileManager.js`

Changes:

```javascript
// Profiles now query subscription for shared settings
async getBotProfile(botId) {
  const profile = // get from bot_profiles
  const bot = // get from bots table
  const subscription = // get from subscriptions

  return {
    ...profile,
    prefix: subscription.prefix,  // Inherited from subscription
    admins: subscription.admins,  // Inherited from subscription
  }
}
```

#### Deliverables

- ✅ Multi-bot subscriptions working
- ✅ License codes support maxBotsPerUse
- ✅ Redemption flow updated
- ✅ Bot limits enforced

#### Testing

```javascript
// Test 1: Create multi-bot subscription
1. Create license: duration=1mo, maxBotsPerUse=5
2. User redeems code
3. Chooses to create 3 bots
4. Verify:
   - 1 subscription created
   - 3 bots linked to it
   - 3 tokens auto-assigned
   - All 3 bots started

// Test 2: Add bots to existing subscription
1. User with existing subscription redeems new code
2. Chooses to add 2 more bots
3. Verify:
   - Subscription duration extended
   - 2 additional bots created
   - Total bots = 5
   - All share same subscription

// Test 3: Bot limit enforcement
1. User with 5/5 bots tries to add more
2. Verify: Error message "Subscription limit reached"
```

---

### **PHASE 4: Shared Settings System**

**Priority**: 🟡 MEDIUM  
**Estimated Time**: 6-8 hours  
**Status**: ⏳ Pending

#### Goals

- Implement subscription-level settings
- Create admin management system
- Prefix propagation to all bots
- Settings update commands

#### Tasks

##### 4.1 Create SubscriptionSettingsManager

**File**: `src/MainController/managers/SubscriptionSettingsManager.js`

Methods:

```javascript
// Prefix Management
async updatePrefix(subscriptionId, newPrefix)
async getPrefix(subscriptionId)

// Admin Management
async addAdmin(subscriptionId, userId, addedBy)
async removeAdmin(subscriptionId, userId)
async getAdmins(subscriptionId)
async isAdmin(subscriptionId, userId)
async isOwnerOrAdmin(subscriptionId, userId)

// Settings Propagation
async propagatePrefixToAllBots(subscriptionId)
async broadcastSettingsUpdate(subscriptionId, settings)
```

##### 4.2 Create Subscription Commands

**File**: `src/MainController/commands/Subscription/settings.js`

```javascript
Command: /subscription settings

Shows embed with:
- Subscription ID
- Owner
- Status (Active/Expired)
- Bots count (3/5)
- Current prefix
- Admins list
- Expiration date
```

**File**: `src/MainController/commands/Subscription/prefix.js`

```javascript
Command: /subscription prefix <new_prefix>

Checks:
- User is owner or admin
- Validates prefix (max 5 chars)

Actions:
- Updates subscription.prefix
- Sends update to all bots in subscription
- Shows success: "Prefix updated to '!' for all 5 bots"
```

**File**: `src/MainController/commands/Subscription/admin-add.js`

```javascript
Command: /subscription admin add <user>

Checks:
- User is subscription owner (not just admin)
- Target user not already admin

Actions:
- Adds user to subscription_admins table
- Shows confirmation
```

**File**: `src/MainController/commands/Subscription/admin-remove.js`

```javascript
Command: /subscription admin remove <user>

Checks:
- User is subscription owner
- Target user is admin

Actions:
- Removes user from subscription_admins table
- Shows confirmation
```

##### 4.3 Update Dashboard Command

**File**: `src/MainController/commands/Public/dashboard.js`

Changes:

```javascript
// OLD: Shows individual bots
// NEW: Shows subscriptions, then bots

Layout:
┌─────────────────────────────────────┐
│      Your Subscriptions             │
├─────────────────────────────────────┤
│ Subscription: sub_001               │
│ Status: Active (expires in 30 days) │
│ Bots: 3/5                           │
│ Prefix: !                           │
│                                     │
│ Bots in this subscription:          │
│  1. MusicBot1 (Online)              │
│  2. MusicBot2 (Online)              │
│  3. MusicBot3 (Offline)             │
│                                     │
│ [Manage Subscription] [Add Bot]     │
└─────────────────────────────────────┘
```

#### Deliverables

- ✅ Subscription settings commands working
- ✅ Admin system functional
- ✅ Prefix updates propagate to all bots
- ✅ Dashboard shows subscription view

#### Testing

```javascript
// Test 1: Prefix update
1. User with 5 bots updates prefix: /subscription prefix $
2. Send command to any bot: $play song
3. Verify all 5 bots respond to $ prefix

// Test 2: Admin system
1. Owner adds Alice as admin
2. Alice runs: /subscription prefix >
3. Verify: Success (Alice has permission)
4. Alice tries: /subscription admin add Bob
5. Verify: Error (Only owner can add admins)

// Test 3: Settings view
1. Run: /subscription settings
2. Verify shows:
   - Current prefix
   - Admin list
   - Bot count
   - Expiration date
```

---

### **PHASE 5: Data Migration**

**Priority**: 🔴 HIGH  
**Estimated Time**: 4-6 hours  
**Status**: ⏳ Pending

#### Goals

- Safely migrate existing JSON data to SQLite
- Preserve all subscriptions and bots
- Validate data integrity
- Create rollback plan

#### Tasks

##### 5.1 Create Backup Script

**File**: `scripts/backup_json_data.js`

```javascript
const fs = require('fs');
const path = require('path');

// Backup process
1. Create timestamped backup folder
2. Copy all JSON files
3. Create metadata file with counts
4. Compress to .zip
5. Log backup location
```

##### 5.2 Create Migration Script

**File**: `src/shared/database/migrations/migrate_from_json.js`

Process:

```javascript
1. Read subscriptions.json
2. Group subscriptions by ownerId
3. For each owner:
   a. Create single subscription
   b. Set max_bots = count of their bots
   c. Extract prefix from first bot profile (if exists)

4. For each bot in old system:
   a. Create bot record linked to subscription
   b. Migrate profile data
   c. Link token from tokens.json
   d. Mark token as used

5. Migrate tokens.json:
   a. Move tokens from 'list' to tokens table
   b. Mark used tokens
   c. Add unused tokens to stock

6. Migrate codes.json:
   a. Copy to license_codes table
   b. Set max_bots_per_use = 1 (maintain old behavior)

7. Migrate usage tracking:
   a. Create license_usage records

8. Validation:
   a. Count before: X subscriptions, Y bots
   b. Count after: Should match
   c. All relationships valid
```

##### 5.3 Create Validation Script

**File**: `scripts/validate_migration.js`

Checks:

```javascript
1. Subscription count matches
2. Bot count matches
3. All bots have:
   - Valid subscription link
   - Profile data
   - Token assignment
4. All tokens accounted for
5. No orphaned records
6. Foreign key integrity
```

##### 5.4 Migration Execution Plan

**PRE-MIGRATION** (1 hour before):

```bash
# 1. Announce maintenance window
# 2. Stop all bots
# 3. Backup database
npm run backup:database

# 4. Create restore point
git commit -am "Pre-migration checkpoint"
```

**MIGRATION** (Deploy):

```bash
# 1. Run migration
node src/shared/database/migrations/migrate_from_json.js

# 2. Validate
node scripts/validate_migration.js

# 3. If validation passes:
#    - Switch to SQLite in production
#    - Restart bots
# 4. If validation fails:
#    - Restore from backup
#    - Diagnose issues
```

**POST-MIGRATION** (Monitor):

```bash
# 1. Monitor logs for errors
# 2. Verify bot functionality
# 3. Check subscription queries
# 4. Confirm user operations work
```

#### Deliverables

- ✅ JSON data backed up
- ✅ All data migrated to SQLite
- ✅ Validation passed
- ✅ Old JSON files archived (not deleted)

#### Testing

```javascript
// Pre-migration test (on copy)
1. Copy production database to test environment
2. Run migration script
3. Run validation
4. Test all functionality
5. Document any issues
6. Fix issues
7. Repeat until perfect

// Production migration
// Only proceed if test migration succeeds 100%
```

---

### **PHASE 6: Testing & Quality Assurance**

**Priority**: 🔴 CRITICAL  
**Estimated Time**: 8-10 hours  
**Status**: ⏳ Pending

#### Test Categories

##### 6.1 Unit Tests

Test individual functions:

- SQLiteService CRUD operations
- TokenStockService auto-assignment
- SubscriptionManager multi-bot logic
- LicenseManager validation
- BotProfileManager inheritance

##### 6.2 Integration Tests

Test component interactions:

- Redeem flow end-to-end
- Bot creation with token assignment
- Settings propagation
- Admin permissions
- Subscription expiration

##### 6.3 Load Tests

Test performance:

- Create 100 subscriptions
- Add 1000 bots
- Query performance
- Concurrent operations
- Database locks

##### 6.4 User Acceptance Tests

Real-world scenarios:

1. **New user journey**:
   - Redeem first code
   - Create 3 bots
   - Update prefix
   - Add admin
   - Verify all bots work

2. **Existing user migration**:
   - User with 5 old subscriptions
   - After migration: 1 subscription with 5 bots
   - All bots still work
   - Settings preserved

3. **Multi-redemption**:
   - User redeems code for 5 bots
   - Later redeems code for 5 more bots
   - Subscription extended
   - Now has 10 bots total
   - All share settings

##### 6.5 Edge Cases

- Token stock depleted (no tokens available)
- Max bots reached (can't add more)
- Subscription expired (bots stop)
- Invalid token in stock
- Concurrent bot creation
- Network failures during creation

##### 6.6 Rollback Tests

- Migration fails halfway
- Database corruption
- Restore from backup
- Verify functionality

#### Test Checklist

```
Unit Tests
  [ ] SQLiteService.initialize()
  [ ] SQLiteService.query()
  [ ] SQLiteService.transaction()
  [ ] TokenManager.getAvailableToken()
  [ ] TokenManager.markTokenAsUsed()
  [ ] SubscriptionManager.createSubscription()
  [ ] SubscriptionManager.addBotToSubscription()
  [ ] LicenseManager.validateAndUseLicense()
  [ ] BotProfileManager.updateBotProfile()

Integration Tests
  [ ] Full redeem flow (new user)
  [ ] Full redeem flow (existing user)
  [ ] Token auto-assignment
  [ ] Prefix propagation
  [ ] Admin permissions
  [ ] Subscription expiration handling

Load Tests
  [ ] 100 concurrent bot creations
  [ ] 1000 database queries
  [ ] Token stock with 10,000 tokens
  [ ] Subscription with 100 bots

Edge Cases
  [ ] No tokens available
  [ ] Max bots limit reached
  [ ] Expired subscription
  [ ] Invalid token
  [ ] Database connection lost
  [ ] Concurrent redemptions

Rollback Tests
  [ ] Backup restoration
  [ ] Partial migration rollback
  [ ] Database integrity check
```

---

## Detailed File Changes

### Files to CREATE

#### Core SQLite Infrastructure

```
src/shared/database/SQLiteService.js              [400 lines]
database/migrations/001_initial_schema.sql        [200 lines]
src/shared/database/migrations/migrate.js         [150 lines]
src/shared/database/migrations/migrate_from_json.js [500 lines]
```

#### Services

```
src/MainController/services/TokenStockService.js  [300 lines]
src/MainController/managers/SubscriptionSettingsManager.js [250 lines]
```

#### Commands - Owner (Tokens)

```
src/MainController/commands/Owner/tokens-add.js     [150 lines]
src/MainController/commands/Owner/tokens-list.js    [200 lines]
src/MainController/commands/Owner/tokens-remove.js  [100 lines]
src/MainController/commands/Owner/tokens-test.js    [150 lines]
src/MainController/commands/Owner/tokens-refresh.js [120 lines]
```

#### Commands - Subscription

```
src/MainController/commands/Subscription/settings.js    [180 lines]
src/MainController/commands/Subscription/prefix.js      [120 lines]
src/MainController/commands/Subscription/admin-add.js   [100 lines]
src/MainController/commands/Subscription/admin-remove.js [100 lines]
```

#### Scripts

```
scripts/backup_json_data.js           [80 lines]
scripts/validate_migration.js         [150 lines]
```

**Total New Files**: 17 files, ~3,750 lines of code

---

### Files to MODIFY

#### Managers

```
src/MainController/managers/TokenManager.js          [+200 lines]
src/MainController/managers/SubscriptionManager.js   [+300 lines]
src/MainController/managers/LicenseManager.js        [+100 lines]
src/MainController/managers/BotProfileManager.js     [+80 lines]
```

#### Event Handlers

```
src/MainController/events/interactionCreate/redeemHandler.js [+150 lines]
```

#### Commands

```
src/MainController/commands/Public/dashboard.js [+200 lines]
src/MainController/commands/License/redeem.js   [+50 lines]
```

#### Configuration

```
package.json                 [+2 dependencies]
src/shared/utils/constants.js [+10 constants]
```

**Total Modified Files**: 9 files, ~1,092 new lines

---

### Files to DEPRECATE (Keep for Reference)

```
database/data/*.json  → database/backup/
```

---

## Testing Strategy

### Test Environments

#### 1. Local Development

- SQLite in-memory database
- Mock Discord client
- Fast feedback loop
- Unit test focus

#### 2. Staging Server

- SQLite file database
- Real Discord bot
- Integration tests
- Performance testing

#### 3. Production

- Full migration
- Real users
- Monitoring
- Gradual rollout

### Test Data

#### Minimal Test Set (Quick Tests)

```
- 1 subscription with 1 bot
- 1 subscription with 5 bots
- 2 users with 1 subscription each
- 10 tokens in stock
- 5 license codes
```

#### Full Test Set (Comprehensive)

```
- 20 subscriptions
- 100 bots total
- 10 users
- 200 tokens in stock
- 50 license codes
- Various expiration dates
- Mix of active/expired/suspended
```

### Test Scenarios

#### Scenario 1: New User First Redemption

```
Given: New user with no subscriptions
When: User redeems code for 5 bots
Then:
  - 1 subscription created
  - User chooses to create 3 bots
  - 3 bots created successfully
  - 3 tokens auto-assigned from stock
  - All 3 bots online
  - Subscription shows 3/5 bots
  - All bots respond to default prefix
```

#### Scenario 2: Existing User Adds More Bots

```
Given: User with subscription (3/10 bots)
When: User redeems new code
Then:
  - Subscription duration extended
  - User can add up to 7 more bots
  - User chooses to add 2 bots
  - Total bots = 5/10
  - All 5 bots share same prefix
```

#### Scenario 3: Admin Management

```
Given: Subscription with owner Alice
When: Alice adds Bob as admin
Then:
  - Bob appears in admins list
  - Bob can update prefix
  - Bob can modify bot profiles
  - Bob CANNOT add more admins
  - Bob CANNOT delete subscription
```

#### Scenario 4: Token Stock Depletion

```
Given: Token stock has 2 available tokens
When: User tries to create 5 bots
Then:
  - Only 2 bots created
  - Warning: "Insufficient tokens in stock"
  - Owner notified
  - User can create remaining 3 bots later
```

#### Scenario 5: Subscription Expiration

```
Given: Subscription expiring in 1 day
When: Expiration monitoring runs
Then:
  - Owner receives warning notification
  - All bots continue running

When: Subscription expires
Then:
  - All bots in subscription stopped
  - Owner receives expiration notification
  - Subscription status = "expired"
  - Tokens freed back to stock
```

---

## Deployment Plan

### Pre-Deployment (T-24 hours)

#### Announce Maintenance

```
Discord Announcement:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🔔 SCHEDULED MAINTENANCE 🔔

Date: [DATE]
Time: [TIME] (Expected duration: 2 hours)

We're upgrading our subscription system with exciting new features:
  ✨ Multi-bot subscriptions
  ✨ Bulk bot management
  ✨ Shared settings across all your bots
  ✨ Admin permissions
  ✨ Improved performance

What to expect:
  • Brief downtime during migration
  • All your bots and settings will be preserved
  • You may need to rejoin voice channels after restart

Thank you for your patience!
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

#### Final Checks

```
[ ] All tests passing
[ ] Code reviewed
[ ] Migration tested on copy of production data
[ ] Backup script tested
[ ] Rollback plan documented
[ ] Team available for support
```

---

### Deployment (T-0)

#### Step 1: Pre-Migration (15 min)

```bash
# Stop all bots
pm2 stop all

# Backup database
node scripts/backup_json_data.js
# Output: database/backup/backup_20260208_120000.zip

# Verify backup
node scripts/verify_backup.js

# Tag git release
git tag v2.0.0-pre-migration
git push --tags
```

#### Step 2: Migration (30 min)

```bash
# Run database schema creation
node src/shared/database/migrations/migrate.js
# Creates: database/sqlite/main.db

# Run data migration
node src/shared/database/migrations/migrate_from_json.js
# Migrates all data from JSON to SQLite

# Validate migration
node scripts/validate_migration.js
# Expected output: ✅ All checks passed

# If validation fails:
#   STOP! Investigate issues
#   Restore from backup if needed
```

#### Step 3: Switch to SQLite (5 min)

```bash
# Update configuration
# Set: USE_SQLITE=true in .env

# Deploy new code
git pull origin main
npm install  # Install new dependencies

# Test database connection
node scripts/test_db_connection.js
```

#### Step 4: Restart Services (10 min)

```bash
# Restart main controller
pm2 restart main-controller

# Wait for ready signal
# Monitor logs: pm2 logs main-controller

# Verify subscriptions loaded
# Expected log: "Loaded X subscriptions with Y bots"

# Start sub-controllers
pm2 restart sub-controller-1
pm2 restart sub-controller-2
# ... etc

# Monitor bot startup
pm2 logs sub-controller-1
# Expected: All bots connecting
```

#### Step 5: Post-Deployment Validation (20 min)

```bash
# Test 1: Query subscriptions
# Run: /subscription settings
# Verify: Shows correct data

# Test 2: Create test bot
# Run: /redeem [test-code]
# Verify: Creates bot successfully

# Test 3: Update prefix
# Run: /subscription prefix $$
# Verify: All bots respond to $$

# Test 4: Check token stock
# Run: /owner tokens list
# Verify: Shows available tokens

# Test 5: Run diagnostics
node scripts/post_deployment_check.js
# Checks:
#   - Database queries
#   - Bot connectivity
#   - Subscription status
#   - Token stock levels
```

---

### Post-Deployment (T+2 hours)

#### Monitoring (24-48 hours)

```
Monitor:
  [ ] Application logs (errors)
  [ ] Database performance (query times)
  [ ] Bot uptime
  [ ] User feedback (Discord)
  [ ] Token stock levels
  [ ] Subscription expirations
```

#### Success Metrics

```
✅ All existing bots online
✅ All subscriptions migrated
✅ No data loss
✅ New features working
✅ Response time < 200ms
✅ Zero critical errors
```

#### Rollback Criteria

```
❌ Data loss detected
❌ Bots failing to start
❌ Database errors
❌ Subscription queries failing
❌ Critical bugs in new features
```

---

### Rollback Plan (If Needed)

#### Step 1: Stop Services

```bash
pm2 stop all
```

#### Step 2: Restore JSON Database

```bash
# Unzip backup
unzip database/backup/backup_20260208_120000.zip -d database/data/

# Verify restoration
ls -la database/data/
# Should show: subscriptions.json, tokens.json, codes.json, etc.
```

#### Step 3: Revert Code

```bash
git revert HEAD  # Undo migration
# OR
git checkout v1.9.0  # Go back to stable version
```

#### Step 4: Restart Old System

```bash
# Set: USE_SQLITE=false in .env
pm2 restart all
```

#### Step 5: Verify Functionality

```bash
# Test old system works
# Run: /dashboard
# Run: /redeem [code]
```

#### Step 6: Post-Mortem

```
Document:
  - What went wrong
  - Why it went wrong
  - How to prevent it
  - Lessons learned
```

---

## Success Criteria

### Phase 1 (Database Setup)

- ✅ SQLite database created
- ✅ All tables with proper schema
- ✅ Migration runner working
- ✅ No errors in logs

### Phase 2 (Token Stock)

- ✅ Owner can add/remove tokens
- ✅ Tokens auto-assigned to new bots
- ✅ Low stock alerts working
- ✅ Token validation functional

### Phase 3 (Multi-Bot Subscriptions)

- ✅ User can create multiple bots from one code
- ✅ Bot limits enforced
- ✅ Subscription tracking accurate
- ✅ Bot-to-subscription links correct

### Phase 4 (Shared Settings)

- ✅ Prefix change affects all bots
- ✅ Admin system working
- ✅ Permission checks enforced
- ✅ Settings propagate correctly

### Phase 5 (Migration)

- ✅ All data migrated successfully
- ✅ Validation passes 100%
- ✅ No data loss
- ✅ Performance acceptable

### Phase 6 (Testing)

- ✅ All tests passing
- ✅ Load tests successful
- ✅ Edge cases handled
- ✅ User acceptance positive

---

## Risk Matrix

| Risk                       | Probability | Impact   | Mitigation                              |
| -------------------------- | ----------- | -------- | --------------------------------------- |
| Data loss during migration | Low         | Critical | Full backup + validation                |
| Token stock depletion      | Medium      | High     | Low stock alerts + monitoring           |
| Performance degradation    | Low         | Medium   | Proper indexing + query optimization    |
| Bugs in new features       | Medium      | Medium   | Comprehensive testing + gradual rollout |
| User confusion             | Medium      | Low      | Clear documentation + announcement      |
| SQLite corruption          | Very Low    | Critical | Regular backups + WAL mode              |
| Concurrent write conflicts | Low         | Medium   | Proper transaction handling             |
| Rollback failure           | Very Low    | Critical | Test rollback process                   |

---

## Support Plan

### During Migration Window

- All developers on call
- Discord support channel active
- Fast response to issues
- Prepared rollback plan

### Post-Migration (Week 1)

- Daily check-ins
- Monitor user feedback
- Quick bug fixes
- Documentation updates

### Long-Term

- Weekly database backups
- Monthly performance review
- Quarterly token stock audit
- User feedback integration

---

## Documentation Updates

### User Documentation

- Update: Getting Started Guide
- Update: Redeeming License Codes
- New: Managing Multiple Bots
- New: Subscription Settings
- New: Admin Permissions
- New: FAQ (migration questions)

### Developer Documentation

- Update: Database Schema
- New: SQLite Service API
- Update: Manager APIs
- New: Migration Guide
- Update: Testing Guide

---

## Timeline Summary

```
Week 1: Phase 1 + Phase 2
  ├─ Day 1-2: Database infrastructure
  ├─ Day 3-4: Token stock system
  └─ Day 5: Testing & review

Week 2: Phase 3 + Phase 4
  ├─ Day 1-3: Multi-bot subscriptions
  ├─ Day 4-5: Shared settings
  └─ Testing throughout

Week 3: Phase 5 + Phase 6
  ├─ Day 1-2: Migration scripts
  ├─ Day 3-4: Comprehensive testing
  └─ Day 5: Documentation

Week 4: Deployment
  ├─ Day 1-3: Final testing
  ├─ Day 4: Migration (production)
  └─ Day 5: Monitoring & fixes
```

**Total Time**: 4 weeks (part-time) or 2 weeks (full-time)

---

**Document Version**: 1.0  
**Last Updated**: 2026-02-08  
**Status**: Ready for Implementation
