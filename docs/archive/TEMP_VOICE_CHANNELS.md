# Temporary Voice Channels & Come/Leave Commands

## 📋 Overview

This document explains the temporary voice channel feature and the `come` and `leave` commands that allow dynamic bot movement in Discord servers with multiple music bots.

---

## 🎯 Feature Purpose

The temporary voice channel system allows users to dynamically summon available music bots to their voice channel while ensuring bots prioritize their permanent channels and don't interfere with each other.

---

## 🔑 Key Concepts

### **Permanent Channel (`permChannelId`)**

- The bot's primary home channel
- Bot auto-joins this channel on startup
- Bot stays here if there are users present
- Takes priority over temporary channels

### **Temporary Channel (`tempChannelId`)**

- A user-requested channel where the bot temporarily operates
- Set when a user uses the `come` command
- Cleared when:
  - User uses the `leave` command
  - Bot restarts/reloads

---

## 🤖 Bot Availability Logic

A bot is considered **AVAILABLE** when:

1. Its permanent channel (`permChannelId`) is empty (no users, excluding bots)
2. Its temporary channel (`tempChannelId`) is empty OR doesn't exist

A bot is considered **BUSY** when:

- Its permanent channel has users, OR
- Its temporary channel has users

---

## 📝 Commands

### **`come` Command**

**Aliases:** `join`, `تعال`  
**Scope:** Global (only one bot responds per server)  
**Description:** Moves an available bot to the user's voice channel

**Behavior:**

1. Checks if user is in a voice channel
2. Verifies bot has permissions to join and speak
3. Finds all bots in the server
4. Iterates through bots to find the first available one:
   - Skips bots without a permanent channel
   - Skips bots whose permanent channel has users
   - Skips bots whose temporary channel has users
5. Moves the selected bot to the user's voice channel
6. Stores the user's channel ID as `tempChannelId` in the bot's profile
7. Persists the change to the database

**Error Messages:**

- `❌ | You need to be in a voice channel!`
- `❌ | I need permissions to join and speak in your voice channel!`
- `❌ | No bots available in this server!`
- `❌ | No available bots right now. All bots are busy in their channels!`

**Success Message:**

- `✅ | **Bot Name** has joined your voice channel!`

---

### **`leave` Command**

**Aliases:** `disconnect`, `اطلع`  
**Scope:** Global (only one bot responds per server)  
**Description:** Makes the bot return to its permanent channel and clears temp channel assignment

**Behavior:**

1. Checks if the bot is in a voice channel
2. Verifies the bot has a temp channel set (was summoned via `come`)
3. Clears `tempChannelId` from the bot's profile (memory)
4. Saves the change to the database
5. Stops any playing music
6. Leaves the current voice channel
7. Rejoins the permanent channel if it exists

**Error Messages:**

- `❌ | No bots available in this server!`
- `❌ | I'm not in any voice channel!`
- `❌ | I'm not in a temporary channel. Use the 'come' command first!`

**Success Messages:**

- `✅ | Returned to my permanent channel: #channel-name`
- `✅ | Left the voice channel!`

---

## 🔄 Bot Startup Behavior

When a MusicBot starts or restarts:

1. **Reset temporary channel assignment:**

   ```javascript
   this.config.profile.tempChannelId = null;
   ```

2. **Persist reset to database:**
   - Updates `botProfiles` in `subscriptions.json`
   - Sets `tempChannelId` to `null`
   - Updates `updatedAt` timestamp

3. **Join permanent channel:**
   - If `permChannelId` is set, bot joins that channel
   - This happens via `updateProfile()` call

**Why reset on startup?**

- Ensures fresh state after crashes
- Prevents bots from being stuck in stale temp channels
- Guarantees bots return to their designated permanent channels

---

## 💾 Database Schema

The `tempChannelId` is stored in the bot's profile:

```json
{
  "botProfiles": {
    "123456789": {
      "botId": "123456789",
      "name": "My Music Bot",
      "permChannelId": "999888777", // Permanent channel
      "tempChannelId": "111222333", // Temporary channel (can be null)
      "activity": "Music",
      "prefix": "",
      "updatedAt": "2026-02-05T10:00:00.000Z"
    }
  }
}
```

---

## 🎮 Usage Examples

### **Example 1: Basic Come & Leave**

```
User: !come
Bot: ✅ | **Music Bot #1** has joined your voice channel!

[User enjoys music...]

User: !leave
Bot: ✅ | Returned to my permanent channel: #music-lounge
```

---

### **Example 2: Multi-Bot Server**

**Server Setup:**

- Bot A: Permanent channel = `#lounge-a`
- Bot B: Permanent channel = `#lounge-b`
- Bot C: Permanent channel = `#lounge-c`

**Scenario:**

```
User in #lounge-a (3 users):
User: !come
→ Bot A is BUSY (users in its perm channel)
→ Bot B is AVAILABLE (no users in #lounge-b)
→ Bot B joins user's channel
→ Bot B's tempChannelId = user's channel

User in #party-room (5 users):
User: !come
→ Bot A is BUSY
→ Bot B is BUSY (in temp channel)
→ Bot C is AVAILABLE
→ Bot C joins #party-room
→ Bot C's tempChannelId = #party-room
```

---

### **Example 3: Bot Restart**

```
Before Restart:
- Bot A: permChannelId = #music, tempChannelId = #party

After Restart:
- Bot A: permChannelId = #music, tempChannelId = null
- Bot A automatically joins #music
```

---

## 🔧 Technical Implementation

### **Files Modified/Created:**

1. **`src/MusicBot/Commands/come.js`** (NEW)
   - Implements the come command logic
   - Finds available bots
   - Updates database

2. **`src/MusicBot/Commands/leave.js`** (NEW)
   - Implements the leave command logic
   - Clears temp channel
   - Returns to permanent channel

3. **`src/MusicBot/MusicBot.js`** (MODIFIED)
   - Added `tempChannelId` reset on startup
   - Persists reset to database

### **Key Functions:**

**Finding Available Bots:**

```javascript
for (const musicBot of serverBots) {
  const permChannel = await musicBot.client.channels.fetch(permChannelId);
  const permChannelHasUsers =
    permChannel?.members?.filter((m) => !m.user.bot).size > 0;

  if (permChannelHasUsers) continue; // Bot is busy

  // Check temp channel...
  if (tempChannelHasUsers) continue; // Bot is busy

  // Bot is available!
  selectedBot = musicBot;
  break;
}
```

**Database Updates:**

```javascript
const DatabaseService = (
  await import("../../shared/database/DatabaseService.js")
).default;
const profiles =
  (await DatabaseService.get("subscriptions", "botProfiles")) || {};

if (profiles[botId]) {
  profiles[botId].tempChannelId = userChannelId; // or null
  profiles[botId].updatedAt = new Date().toISOString();
  await DatabaseService.set("subscriptions", "botProfiles", profiles);
}
```

---

## ⚠️ Important Notes

1. **Global Scope Commands:**
   - Both `come` and `leave` use global scope
   - Only the primary bot (lowest ID) responds
   - Prevents duplicate responses

2. **Bot Permissions:**
   - Bot must have `CONNECT` and `SPEAK` permissions
   - Commands verify permissions before attempting to join

3. **Music Handling:**
   - `leave` command stops any playing music before leaving
   - This prevents music from continuing to play in empty channels

4. **Database Consistency:**
   - All changes are persisted to database immediately
   - Ensures state is maintained across bot restarts

5. **Error Handling:**
   - All database operations are wrapped in try-catch
   - Errors are logged but don't crash the bot

---

## 🚀 Future Enhancements

Potential improvements to consider:

1. **Auto-return timeout:**
   - Bot automatically returns to permanent channel after X minutes of inactivity

2. **Priority system:**
   - Allow users to request specific bots if available

3. **Temp channel queue:**
   - If no bots available, queue the request

4. **Analytics:**
   - Track bot usage and popular channels

---

**Status:** ✅ **COMPLETE** - Temp Voice Channels & Come/Leave Commands  
**Last Updated:** 2026-02-05  
**Version:** 1.0.0
