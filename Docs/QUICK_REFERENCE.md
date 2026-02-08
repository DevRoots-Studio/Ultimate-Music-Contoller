# Quick Reference: Subscription System Changes

This document provides a quick overview of what's changing in the subscription system migration.

---

## What's Changing?

### Before (Current System)

```
1 License Code = 1 Bot = 1 Subscription

User wants 10 bots:
  → Must redeem 10 different codes
  → Creates 10 separate subscriptions
  → Provides 10 tokens manually
  → To change prefix: update 10 bot profiles
```

### After (New System)

```
1 License Code = 1 Subscription = Up to N Bots

User wants 10 bots:
  → Redeems 1 code (allowing 10 bots)
  → Creates 1 subscription
  → Tokens auto-assigned from stock
  → To change prefix: update subscription once, affects all 10 bots
```

---

## Key Features

### ✨ Multi-Bot Subscriptions

- **Before**: Each bot needs its own subscription
- **After**: One subscription manages multiple bots
- **Benefit**: Easier to manage many bots

### 🎫 Token Stock System

- **Before**: User provides token for each bot
- **After**: Tokens pre-configured, auto-assigned
- **Benefit**: No manual token entry needed

### ⚙️ Shared Settings

- **Before**: Each bot has individual prefix, settings
- **After**: Subscription has shared prefix for all bots
- **Benefit**: Update once, applies to all bots

### 👥 Admin System

- **Before**: Only owner can manage bots
- **After**: Owner can add admins to help manage
- **Benefit**: Delegate management to trusted users

### 💾 SQLite Database

- **Before**: JSON files (st.db wrapper)
- **After**: SQLite with proper relationships
- **Benefit**: Better performance, data integrity, querying

---

## Data Structure Comparison

### Subscriptions

**Before**:

```json
{
  "id": "sub_timestamp_BOT_ID",
  "botId": "123456789",
  "ownerId": "user123",
  "serverId": "server456",
  "endDate": "2027-01-01"
}
```

**After** (SQLite):

```sql
-- subscriptions table
id          | owner_id | server_id  | max_bots | prefix | end_date
------------|----------|------------|----------|--------|----------
sub_001     | user123  | server456  | 10       | !      | 2027-01-01

-- bots table
bot_id      | subscription_id | token_id
------------|-----------------|----------
123456789   | sub_001         | 1
234567890   | sub_001         | 2
345678901   | sub_001         | 3
```

### Profiles

**Before**:

```json
{
  "botId": "123456789",
  "name": "Music Bot",
  "avatar": "url",
  "prefix": "!" // Individual prefix per bot
}
```

**After**:

```sql
-- bot_profiles table (individual settings)
bot_id      | name       | avatar_url
------------|------------|------------
123456789   | Music Bot  | url1
234567890   | Party Bot  | url2

-- Prefix inherited from subscription
-- Query joins subscription to get shared prefix
```

### Tokens

**Before**:

```json
{
  "list": [
    {
      "botId": "123456789",
      "token": "MTQ1Nj...",
      "serverId": "server456"
    }
  ],
  "stock": [] // Unused
}
```

**After**:

```sql
id | client_id | token      | is_used | used_by_bot_id
---|-----------|------------|---------|----------------
1  | 123456789 | MTQ1Nj...  | 1       | bot_111
2  | 234567890 | MTQxOT...  | 0       | NULL         ← Available
3  | 345678901 | MTQxND...  | 0       | NULL         ← Available
```

---

## Commands Comparison

### Creating Bots

**Before**:

```
User: /redeem CODE123
Bot: "Enter Bot Token"
User: [types token]
Bot: "Enter Bot ID"
User: [types bot ID]
Bot: "Enter Server ID"
User: [types server ID]
Bot: ✅ "Bot created!"

// Repeat for each bot...
```

**After**:

```
User: /redeem CODE123

Bot: "How many bots to create? (1-10)"
User: [selects 5]

Bot: ✅ "Created 5 bots!
  - Tokens auto-assigned
  - All linked to subscription sub_001
  - All share prefix: !
  - Time remaining: 1 year"

// 5 bots created in one action!
```

### Managing Settings

**Before**:

```
// Change prefix for 10 bots = 10 commands

/bot profile 111 prefix $
/bot profile 222 prefix $
/bot profile 333 prefix $
... (7 more times)
```

**After**:

```
// Change prefix for 10 bots = 1 command

/subscription prefix $

✅ "Prefix updated to '$' for all 10 bots"
```

### Adding Admins

**Before**:

```
// No admin system
// Only owner can manage bots
```

**After**:

```
Owner: /subscription admin add @Alice

✅ "Alice added as admin"

Now Alice can:
  - Update subscription prefix
  - Modify bot profiles
  - Manage bot channels

Alice CANNOT:
  - Add/remove admins
  - Delete subscription
```

---

## Owner Commands (New)

### Token Management

```bash
# Add token to stock
/owner tokens add
  → Shows modal to paste token
  → Validates with Discord
  → Adds to available pool

# List all tokens
/owner tokens list [filter: all|used|available]
  → Shows paginated list
  → Filter by status

# Test token validity
/owner tokens test [client_id]
  → Tests if token still works
  → Shows ✅ valid or ❌ invalid

# Remove token
/owner tokens remove <client_id>
  → Removes from stock (if not in use)

# Refresh all tokens
/owner tokens refresh
  → Tests all tokens
  → Marks invalid ones
  → Shows health report
```

---

## User Commands (New)

### Subscription Management

```bash
# View subscription info
/subscription settings
  → Shows:
    - Subscription ID
    - Owner
    - Status (active/expired)
    - Bots count (5/10)
    - Current prefix
    - Admins list
    - Expiration date

# Update prefix for all bots
/subscription prefix <new_prefix>
  → Updates prefix for ALL bots in subscription
  → Requires: owner OR admin

# Add admin
/subscription admin add <user>
  → Adds user as subscription admin
  → Requires: owner only

# Remove admin
/subscription admin remove <user>
  → Removes admin permissions
  → Requires: owner only

# List admins
/subscription admins
  → Shows all admins for your subscription
```

---

## Migration Impact

### For Existing Users

**What Stays the Same**:

- ✅ All your bots remain active
- ✅ All bot profiles preserved (names, avatars, etc.)
- ✅ All tokens still work
- ✅ Subscription expiration dates unchanged
- ✅ Server associations maintained

**What Changes**:

- 🔄 Multiple subscriptions merged into one per user
  - Example: You had 5 bots with 5 subscriptions
  - After: 1 subscription with 5 bots
- 🔄 Prefix becomes subscription-level
  - If your bots had different prefixes, first one is used
  - You can change it after migration
- 🆕 You can now add admins to help manage
- 🆕 You can add more bots to existing subscription

**Action Required**:

- ℹ️ Review your subscription after migration
- ℹ️ Set your preferred prefix if it changed
- ℹ️ Consider adding admins if you manage many bots

---

## Example Scenarios

### Scenario 1: New User Experience

**Old Way**:

```
Step 1: Get 3 license codes
Step 2: /redeem CODE1
  - Enter bot 1 token
  - Enter bot 1 ID
  - Enter server ID
Step 3: /redeem CODE2
  - Enter bot 2 token
  - Enter bot 2 ID
  - Enter server ID
Step 4: /redeem CODE3
  - Enter bot 3 token
  - Enter bot 3 ID
  - Enter server ID

Total: 3 codes, ~15 minutes
```

**New Way**:

```
Step 1: Get 1 license code (allows 3 bots)
Step 2: /redeem CODE
  - How many bots? → 3
  - Auto-assign tokens
  - Create 3 bots automatically

Total: 1 code, ~2 minutes
```

### Scenario 2: Managing 20 Bots

**Old Way**:

```
// Change prefix for 20 bots
/bot 1 prefix $
/bot 2 prefix $
...
/bot 20 prefix $

Time: ~10 minutes
Commands: 20
```

**New Way**:

```
/subscription prefix $

Time: ~5 seconds
Commands: 1
```

### Scenario 3: Delegating Management

**Old Way**:

```
// No delegation possible
// Owner must do everything
// Owner shares Discord login? (insecure!)
```

**New Way**:

```
/subscription admin add @TrustedFriend

Now TrustedFriend can:
  - Update all bot names/avatars
  - Change subscription prefix
  - Manage bot channels

Owner retains full control
No password sharing needed
```

---

## Technical Benefits

### Performance

- **Indexed queries**: SQLite indexes speed up lookups
- **Efficient joins**: Related data retrieved in single query
- **Connection pooling**: Reuses database connections
- **Query optimization**: Better performance under load

### Data Integrity

- **Foreign keys**: Ensures relationships are valid
- **Transactions**: All-or-nothing operations
- **Constraints**: Enforces data rules
- **Type checking**: Proper data types

### Maintenance

- **Easier backups**: Single database file
- **Better tooling**: SQLite browser, CLI tools
- **Query language**: Standard SQL for analysis
- **Scalability**: Handles growth better

---

## Frequently Asked Questions

### Q: Will my bots go offline during migration?

**A**: Yes, briefly (estimated 15-30 minutes). We'll announce the maintenance window in advance.

### Q: Will I lose any data?

**A**: No, all data is migrated. We backup everything before starting.

### Q: Do I need to do anything?

**A**: Not required, but recommended:

- Review your subscription after migration
- Set your preferred prefix
- Consider adding admins if helpful

### Q: Can I still create bots the old way?

**A**: The old redemption flow is replaced, but you can still create individual bots through the new system.

### Q: What happens to my existing tokens?

**A**: They're migrated to the new system and marked as "in use" for your bots.

### Q: Can I add more bots to my existing subscription?

**A**: Yes! If your subscription allows it, you can add more bots by redeeming additional codes.

### Q: What if something goes wrong?

**A**: We have a complete rollback plan. If migration fails, we restore from backup and postpone.

### Q: Will this change how my bots work?

**A**: No, bot functionality remains the same. Only the management system changes.

### Q: Can I have different prefixes for different bots?

**A**: No, all bots in a subscription share the same prefix. However, you can create multiple subscriptions if needed.

### Q: How do I know who the admins are?

**A**: Use `/subscription admins` to see all admins for your subscription.

---

## Support

### During Migration

- Watch for announcements in Discord
- Check bot status at: [status page]
- Contact support: [support channel]

### After Migration

- Documentation: See updated guides
- Questions: Ask in [support channel]
- Issues: Report bugs to [bug channel]
- Feedback: Share suggestions in [feedback channel]

---

## Timeline

```
Week 1: Development (Database + Token System)
Week 2: Development (Subscriptions + Settings)
Week 3: Testing + Migration Scripts
Week 4: Production Migration

Estimated Launch: [Date TBD after review]
```

---

## Glossary

**Subscription**: Container for multiple bots with shared settings
**Token Stock**: Pool of pre-configured bot tokens ready for use
**Shared Settings**: Settings that apply to all bots in a subscription (e.g., prefix)
**Individual Settings**: Settings specific to one bot (e.g., name, avatar)
**Admin**: User with delegated permissions to manage a subscription
**Migration**: Process of moving data from JSON to SQLite
**Bot Profile**: Customization data for a specific bot

---

**Document Version**: 1.0  
**Last Updated**: 2026-02-08  
**For Questions**: Contact development team
