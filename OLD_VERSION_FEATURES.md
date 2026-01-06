# Old Version Music Controller - Complete Feature Documentation

> **Complete analysis of the old version to ensure all features are reimplemented in the remake**

---

## 📋 Table of Contents

1. [Project Overview](#project-overview)
2. [Technology Stack](#technology-stack)
3. [Database Structure](#database-structure)
4. [Core Features](#core-features)
5. [Services Architecture](#services-architecture)
6. [Commands System](#commands-system)
7. [Events System](#events-system)
8. [Music Playback Features](#music-playback-features)
9. [Subscription System](#subscription-system)
10. [Bot Management](#bot-management)
11. [User Interface Components](#user-interface-components)
12. [Configuration & Settings](#configuration--settings)

---

## Project Overview

### Application Purpose

A Discord-based Music Bot Controller system that allows users to create and manage their own music bots through a main controller bot. Features subscription management, code redemption, and automated bot provisioning.

### Version Information

- **Name**: Music
- **Version**: 1.0.0
- **Entry Point**: `src/index.js`
- **Module Type**: ES Module (type: "module")
- **Development Command**: `nodemon .`

---

## Technology Stack

### Core Dependencies

```json
{
  "@discordjs/opus": "^0.10.0",
  "@discordjs/voice": "^0.19.1-dev.1760486511-25b22c67a",
  "@distube/soundcloud": "^2.0.4",
  "@distube/youtube": "^1.0.4",
  "@distube/yt-dlp": "^2.0.1",
  "@distube/ytdl-core": "Custom fork from ToddyTheNoobDud",
  "@distube/ytsr": "^2.0.4",
  "@snazzah/davey": "^0.1.7",
  "commandkit": "Custom fork - DevRoots-Commandkit",
  "discord.js": "^14.23.2",
  "distube": "^5.0.7",
  "dotenv": "^17.2.3",
  "ffmpeg-static": "^5.2.0",
  "libsodium-wrappers": "^0.7.15",
  "moment": "^2.30.1",
  "opusscript": "^0.1.1",
  "play-dl": "^1.9.7",
  "rss-parser": "^3.13.0",
  "st.db": "^7.2.10",
  "youtubei.js": "^16.0.0",
  "yt-search": "^2.13.1",
  "ytdl-core-discord": "^1.3.1"
}
```

### Framework & Libraries

- **Discord.js**: v14.23.2 (latest)
- **CommandKit**: Custom fork for command handling
- **DisTube**: v5.0.7 for music playback
- **st.db**: v7.2.10 for JSON-based database
- **Moment.js**: v2.30.1 for time/date handling

---

## Database Structure

### Database Files (JSON-based using st.db)

#### 1. **config.json**

```json
{
  "token": "Main controller bot token",
  "owners": ["670415544222089277", "581617415444627477"],
  "color": "#bfac87",
  "visitor_data": "YouTube visitor data token",
  "po_token": "YouTube PO token"
}
```

**Purpose**: Main configuration for the controller bot
**Fields**:

- `token`: Main bot authentication token
- `owners`: Array of Discord user IDs with admin access
- `color`: Default embed color
- `visitor_data`: YouTube authentication data
- `po_token`: YouTube authentication token for enhanced API access

#### 2. **Bots.json**

```json
{
  "Bots": [
    {
      "token": "Bot token",
      "channelId": "Voice channel ID",
      "clientId": "Bot client ID",
      "ownerId": "Owner Discord ID",
      "name": "Bot display name (optional)",
      "createdAt": "ISO timestamp (optional)",
      "managers": [],
      "shortcuts": {}
    }
  ]
}
```

**Purpose**: Stores all provisioned music bots
**Fields**:

- `token`: Bot's Discord authentication token
- `channelId`: Default voice channel to join
- `clientId`: Bot's Discord client ID
- `ownerId`: Discord user ID of the bot owner
- `name`: Custom bot name (optional)
- `createdAt`: Creation timestamp
- `managers`: Array of additional manager user IDs
- `shortcuts`: Custom command shortcuts

#### 3. **Runs.json**

```json
{
  "Bots": ["clientId1", "clientId2", ...]
}
```

**Purpose**: Tracks currently running bot instances
**Fields**:

- `Bots`: Array of client IDs for bots that are currently online

#### 4. **Subscriptions.json**

```json
{
  "subscriptions": [
    {
      "botId": "Bot client ID",
      "ownerId": "Owner Discord ID",
      "startDate": "ISO timestamp",
      "endDate": "ISO timestamp",
      "duration": "1mo, 1y, etc",
      "status": "active | expired | stopped",
      "createdAt": "ISO timestamp",
      "updatedAt": "ISO timestamp (optional)"
    }
  ]
}
```

**Purpose**: Manages subscription data for each bot
**Status Values**: `active`, `expired`, `stopped`
**Duration Format**: `1m`, `1h`, `1d`, `1w`, `1mo`, `1y`

#### 5. **Codes.json**

```json
{
  "codes": [
    {
      "code": "VAS-XXXXXXXXXXXX",
      "duration": "1mo",
      "maxUses": 1,
      "usedCount": 0,
      "note": "Additional note",
      "createdAt": "ISO timestamp",
      "createdBy": "Admin",
      "status": "active | used"
    }
  ]
}
```

**Purpose**: Manages redemption codes for subscriptions
**Code Format**: `VAS-{12 random hex characters}`
**Status Values**: `active`, `used`

#### 6. **Tokens.json**

```json
{
  "stock": ["token1", "token2", ...]
}
```

**Purpose**: Stores available bot tokens for new provisioning
**Implementation**: FIFO (First In, First Out) token distribution

---

## Core Features

### 1. **Main Controller Bot**

- Runs 24/7 to manage all music bots
- Handles user interactions via slash commands
- Monitors bot health and subscriptions
- Auto-restarts failed bots
- Graceful shutdown with cleanup

### 2. **Multi-Bot Management**

- Provision unlimited music bots
- Each bot operates independently
- Per-bot subscription management
- Individual voice channel persistence
- Automatic bot restart on failure

### 3. **Subscription System**

- Time-based subscriptions (minutes to years)
- Automatic expiry detection
- Subscription extension support
- User notifications (creation, extension, expiry)
- Grace period handling

### 4. **Code Redemption**

- Generate unique license keys
- Multi-use code support
- Code usage tracking
- Duration-flexible codes
- Admin code management

### 5. **Token Management**

- Stock inventory system
- Automatic token claiming
- Token availability checking
- FIFO distribution

---

## Services Architecture

### 1. **BotManager Service** (`BotManager.js`)

#### Core Responsibilities

- Initialize and manage all music bot instances
- Monitor bot health and restart failed bots
- Handle subscription validation
- Manage voice channel persistence
- Coordinate bot lifecycle

#### Key Methods

##### `initialize()`

- Clears stale running bot data
- Starts all bots from database
- Initiates monitoring services
- Starts subscription monitoring
- Starts voice connection monitoring

##### `startBot(botData)`

- Validates subscription before starting
- Creates Discord client with proper intents
- Sets up DisTube music player
- Configures event handlers
- Maintains running bot registry

##### `stopBot(clientId)`

- Gracefully destroys bot client
- Removes from running registry
- Cleans up resources
- Updates database

##### `startNewBotProvisioning(token, ownerId, duration)`

- Validates token and extracts client ID
- Sets default bot name
- Saves to database
- Creates subscription
- Starts the bot instance
- Returns bot details

##### `updateBotProfile(clientId, newName, newAvatarUrl)`

- Updates bot username
- Updates bot avatar
- Saves changes to database

##### `restartBotInstance(clientId)`

- Stops bot
- Waits briefly
- Restarts bot from database

##### `startMonitoringService()`

- Runs every 30 seconds
- Detects offline bots that should be running
- Auto-restarts failed bots
- Removes stale database entries

##### `startSubscriptionMonitoring()`

- Runs every hour
- Checks for expired subscriptions
- Stops bots with expired subscriptions
- Notifies owners

##### `startVoiceConnectionMonitoring()`

- Runs every 5 seconds
- Ensures bots stay in designated voice channels
- Auto-reconnects if disconnected

#### Event Handlers Setup

##### Client Events

- `ready`: Logs successful bot start
- `disconnect`: Cleanup and registry update
- `error`: Error handling and cleanup
- `voiceStateUpdate`: Persists channel changes to database

##### Message Events

- Filters messages by mention or voice channel context
- Prevents cross-bot interference
- Routes to command handler

##### Interaction Events

- Routes button interactions to handler

##### DisTube Events

- `playSong`: Sends now playing embed with controls
- `addSong`: Notifies when song is queued
- `addList`: Notifies when playlist is queued
- `error`: Error notification
- `finish`: End of queue notification
- `disconnect`: Disconnection notification
- `pause`/`resume`: Updates playing message

---

### 2. **BotHandlers Service** (`BotHandlers.js`)

#### Music Command Handler (`handleCommands`)

##### Supported Commands

**Voice Control**

- `come` / `تعال`: Summons bot to user's voice channel

**Playback Control**

- `play <query>` / `p <query>` / `شغل <query>`: Play song/URL
- `skip` / `s` / `تخطي`: Skip current track
- `stop` / `مسح` / `إيقاف`: Stop playback and leave
- `pause` / `وقف`: Pause playback
- `resume` / `استمر`: Resume playback

**Queue Management**

- `queue` / `q` / `معلومات`: Display queue
- `nowplaying` / `np` / `الان`: Show current song

**Audio Settings**

- `volume <0-100>` / `vol <0-100>` / `صوت <0-100>`: Set volume
- `loop` / `repeat` / `كرر` / `عيد`: Toggle repeat mode

**Help**

- `$help` / `اوامر`: Display command list

#### Button Interaction Handler (`handleInteractions`)

##### Control Buttons

- `pauseToggle`: Play/Pause toggle
- `skip`: Skip to next track
- `stop`: Stop playback
- `rewind10`: Rewind 10 seconds
- `forward10`: Forward 10 seconds

##### Mode Buttons

- `repeat`: Cycle repeat modes (off → song → queue)
- `shuffle`: Shuffle queue
- `autoplay`: Toggle autoplay mode

##### Info Buttons

- `queueInfo`: Display queue information (first 5 songs)
- `info`: Show system information

##### Volume Buttons

- `volumeDown`: Decrease volume by 10%
- `volumeUp`: Increase volume by 10%

#### Now Playing Message (`updatePlayingMessage`)

- Updates existing message instead of sending new ones
- Shows current progress
- Displays volume level
- Shows queue position
- Shows repeat/autoplay status
- Includes interactive control panel

---

### 3. **SubscriptionService** (`SubscriptionService.js`)

#### Duration Management

##### `parseDuration(durationString)`

- Supports: `1m`, `1h`, `1d`, `1w`, `1mo`, `1y`
- Validates format
- Returns value and unit object

##### `calculateEndDate(durationString)`

- Uses moment.js for accurate date calculation
- Handles edge cases (leap years, month variations)

##### `formatDuration(durationString)`

- Converts to human-readable format
- Example: "1mo" → "1 month"

##### `formatTimeRemaining(endDate)`

- Shows remaining time in largest unit
- Examples: "5 days", "3 hours", "45 minutes"

#### Subscription CRUD Operations

##### `createSubscription(botId, ownerId, durationString)`

- Creates new subscription
- Sets start and end dates
- Sets status to "active"
- Returns subscription object

##### `getSubscription(botId)`

- Fetches subscription by bot ID
- Returns single subscription or null

##### `getUserSubscriptions(ownerId)`

- Fetches all subscriptions for a user
- Returns array of subscriptions

##### `updateSubscription(botId, newDurationString)`

- Extends existing subscription
- Adds time to current end date
- Updates status to "active" if expired
- Returns updated subscription

##### `deleteSubscription(botId)`

- Removes subscription from database
- Returns success status

#### Subscription Status Management

##### `checkSubscription(botId)`

- Validates if subscription exists
- Checks if subscription is expired
- Returns: `{ valid: true/false, reason: string, subscription: object }`

##### `expireSubscription(botId)`

- Sets status to "expired"
- Removes bot from database
- Removes from running registry
- Logs expiration

##### `getExpiringSubscriptions(days = 7)`

- Returns subscriptions expiring within X days
- Used for warning notifications

##### `getExpiredSubscriptions()`

- Returns all expired or overdue subscriptions
- Used by monitoring service

---

### 4. **RedeemService** (`RedeemService.js`)

#### Code Generation

##### `generateCodeString(length = 12)`

- Uses crypto.randomBytes for security
- Converts to hex and uppercase
- Default 12 characters

##### `createCode(duration, maxUses = 1, note = "")`

- Generates unique code with "VAS-" prefix
- Stores duration, max uses, and note
- Sets initial status to "active"
- Returns code object

#### Code Validation & Usage

##### `validateAndUseCode(codeString)`

- Checks if code exists
- Validates code status
- Checks usage count
- Increments usage counter
- Marks as "used" if fully consumed
- Returns: `{ valid: true, duration: string, note: string }`

**Error Messages**:

- "الكود غير صحيح أو غير موجود." (Invalid code)
- "هذا الكود معطل." (Code is disabled)
- "تم استخدام هذا الكود بالكامل." (Code fully used)

#### Code Management

##### `getAllCodes()`

- Returns all codes from database
- Used for admin listing

##### `deleteCode(codeString)`

- Removes code from database
- Permanent deletion

---

### 5. **NotificationService** (`NotificationService.js`)

#### Helper Methods

##### `getBotDetails(client, botId)`

- Fetches bot user object
- Returns name, avatar, and ID
- Handles fetch failures gracefully

##### `notifyOwner(client, ownerId, message, embed)`

- Sends DM to user
- Supports text or embed
- Logs success/failure

#### Notification Types

##### `notifyBotCreated(client, botId, ownerId, duration)`

- **Color**: Green (#57F287)
- **Title**: "New Bot Activated"
- **Content**: Bot name, ID, duration
- **Trigger**: New bot provisioning

##### `notifySubscriptionExpired(client, botId, ownerId)`

- **Color**: Red (#ED4245)
- **Title**: "Subscription Expired"
- **Content**: Bot stopped, action required
- **Trigger**: Subscription expires

##### `notifySubscriptionExpiring(client, botId, ownerId, timeRemaining)`

- **Color**: Yellow (#FEE75C)
- **Title**: "Subscription Expiring Soon"
- **Content**: Time remaining warning
- **Trigger**: Within 7 days of expiry

##### `notifySubscriptionExtended(client, botId, ownerId, newDuration, newEndDate)`

- **Color**: Green (#57F287)
- **Title**: "Subscription Extended"
- **Content**: Added time, new expiry date
- **Trigger**: Subscription renewal

##### `notifyBotRemoved(client, botId, ownerId)`

- **Color**: Dark Gray (#2b2d31)
- **Title**: "Bot Service Terminated"
- **Content**: Bot removed notification
- **Trigger**: Bot deletion

---

### 6. **TokenService** (`TokenService.js`)

#### Stock Management

##### `addTokens(tokenList)`

- Accepts array of tokens
- Filters duplicates
- Adds to stock
- Returns count of new tokens added

##### `claimToken()`

- Uses FIFO approach (first token)
- Removes claimed token from stock
- Returns token string or null if empty

##### `getStockCount()`

- Returns current stock quantity
- Used for availability checks

#### Usage Flow

1. Admin adds tokens via `/stock add`
2. User redeems code via dashboard
3. System checks stock availability
4. Token is claimed and assigned to new bot
5. Bot is provisioned with claimed token

---

### 7. **YoutubePlugin Service** (`YoutubePlugin.js`)

#### Custom YouTube Integration

##### Purpose

Custom YouTube extractor plugin for DisTube that bypasses bot detection using youtubei.js

##### Features

- Uses visitor_data and po_token for authentication
- Supports videos, playlists, and live streams
- Custom eval shimming for signature deciphering
- Age-restricted content support
- Search functionality

##### Key Methods

###### `init(distube)`

- Creates Innertube instance
- Configures po_token and visitor_data
- Enables player retrieval

###### `validate(url)`

- Uses isYoutubeUrl utility
- Returns boolean validity

###### `getStreamURL(song)`

- Extracts video ID
- Uses WEB_EMBEDDED client for reliability
- Selects format 251 (Opus audio)
- Deciphers URL signatures
- Returns playable stream URL

###### `searchSong(query, options)`

- Searches YouTube
- Returns first valid result
- Creates YoutubeSong object

###### `resolve(url, options)`

- Detects video vs playlist
- For playlists: fetches all items and creates YoutubePlaylist
- For videos: creates YoutubeSong
- Handles shorts, embeds, and various URL formats

#### Platform Configuration

```javascript
Platform.shim.eval = async (data, env) => {
  // Custom eval for signature deciphering
  // Prevents "Sign in to confirm" errors
};
```

---

### 8. **Utilities**

#### `isYoutubeURL.js`

##### Purpose

Robust YouTube URL parser that extracts video IDs, playlist IDs, and validates URLs

##### Supported URL Formats

- `youtube.com/watch?v=VIDEO_ID`
- `youtu.be/VIDEO_ID`
- `youtube.com/embed/VIDEO_ID`
- `youtube.com/v/VIDEO_ID`
- `youtube.com/shorts/VIDEO_ID`
- Playlist URLs with `?list=PLAYLIST_ID`

##### Return Object

```javascript
{
  isValid: boolean,
  isPlaylist: boolean,
  videoId: string | null,
  playlistId: string | null
}
```

---

## Commands System

### Slash Commands (Main Controller)

#### 1. **/dashboard**

**Description**: عرض لوحة التحكم الخاصة ببوتاتك وحالة اشتراكاتك  
**Permissions**: Any user

**Features**:

- Display all user's bots with status indicators
- Show subscription statistics (total, active, expired)
- Interactive select menu to choose bot
- Individual bot management panel
- Subscription renewal interface
- New bot activation button

**User Flow - No Bots**:

1. Shows welcome message
2. Displays "Activate New Bot" button
3. Button opens redeem modal

**User Flow - Has Bots**:

1. Shows statistics embed
2. Displays select menu with all bots
3. User selects a bot → Shows bot details:
   - Bot ID, status, expiration info
   - Rename button (opens modal)
   - Avatar change button (opens modal)
   - Restart button
   - Extend subscription button (opens redeem modal)
   - Back button

**Bot Details View Fields**:

- 🆔 Bot ID
- 📊 Status (Active/Expired)
- ⏳ Expires In
- 📅 Expiration Date (Discord timestamp)
- 📅 Created At

**Actions Available**:

- ✏️ Rename: Opens modal to change bot name
- 🖼️ Avatar: Opens modal to change avatar (URL input)
- 🔄 Restart: Restarts the bot instance
- 💳 Extend Subscription: Opens redeem modal
- Back: Returns to main dashboard

---

#### 2. **/redeem**

**Description**: استخدام كود تفعيل أو تجديد اشتراك  
**Options**:

- `code` (required): كود التفعيل (VAS-XXXX...)
- `botid` (required): معرف البوت (Bot ID)

**Functionality**:

- Validates redemption code
- Checks if bot has existing subscription
- If exists: Extends subscription
- If new: Creates subscription
- Sends notification to owner
- Shows success embed with:
  - 🤖 Bot ID
  - ⏱️ Time Added
  - 📅 New Expiry Date

---

#### 3. **/bots** (Owner Only)

**Description**: Manage and check bot status  
**Subcommands**:

##### `/bots status` or `/bots list`

- Shows all provisioned bots
- Displays running status (🟢/🔴)
- Shows subscription status and time remaining
- Shows owner information
- Footer shows total count and running count

##### `/bots remove <botid>`

- Removes bot from database
- Deletes subscription
- Removes from running registry
- Stops bot if running

##### `/bots restart <botid>`

- Removes from running registry
- Monitoring service will auto-restart

---

#### 4. **/codes** (Owner Only)

**Description**: إدارة تفعيل الأكواد (للمسؤولين فقط)  
**Subcommands**:

##### `/codes generate`

**Options**:

- `duration` (required): المدة (مثال: 1mo, 1y)
- `uses` (optional): عدد مرات الاستخدام (الافتراضي 1)
- `note` (optional): ملاحظة للكود

**Returns**: Embed with:

- 🔑 License Key (monospace code)
- ⏳ Duration
- 🔢 Uses
- 📝 Note

##### `/codes list`

- Shows last 10 active codes
- Displays code, duration, uses (used/max), and note

##### `/codes delete <code>`

- Permanently deletes specified code

---

#### 5. **/stock** (Owner Only)

**Description**: إدارة مخزون التوكنات (للمسؤولين)  
**Subcommands**:

##### `/stock add <tokens>`

- Accepts space-separated tokens
- Filters tokens < 10 characters
- Removes duplicates
- Returns count added and total stock

##### `/stock check`

- Shows current token count
- Color-coded by availability:
  - Green: Stock available
  - Red: Stock empty
- Warning if empty

---

#### 6. **/subscription** (Owner Only)

**Description**: Manage bot subscriptions  
**Subcommands**:

##### `/subscription status <botid>`

- Shows detailed subscription info:
  - Bot ID, Owner ID
  - Status (🟢 Active / 🔴 Expired)
  - Duration, Start/End dates
  - Time Remaining

##### `/subscription list`

- Lists all subscriptions
- Groups by active and expired
- Shows counts in footer

##### `/subscription extend <botid> <duration>`

- Manually extends subscription
- Adds time to current end date
- Notifies owner

##### `/subscription expiring`

- Shows subscriptions expiring in next 7 days
- Displays time left for each

##### `/subscription delete <botid>`

- Deletes subscription
- Notifies owner

---

#### 7. **/help**

**Description**: Display the comprehensive help menu  
**Permissions**: Any user

**Features**:

- Interactive select menu with categories
- Categories:
  - 🎵 Music & Playback
  - 👤 User Dashboard
  - 📦 Admin & Stock
  - 👑 System Owner

**Select Menu Behavior**:

- Shows category overview
- Lists all commands in category
- Clickable slash command mentions
- 5-minute timeout with auto-disable

---

### Message Commands (Music Bots)

All music bots support prefix-based commands. No specific prefix required - bot responds when:

1. Bot is mentioned in the message, OR
2. User is in the same voice channel as the bot

#### Playback Commands

- `play <query>` / `p <query>` / `شغل <query>`
- `skip` / `s` / `تخطي`
- `stop` / `مسح` / `إيقاف`
- `pause` / `وقف`
- `resume` / `استمر`

#### Queue Commands

- `queue` / `q` / `معلومات`
- `nowplaying` / `np` / `الان`

#### Settings Commands

- `volume <0-100>` / `vol <0-100>` / `صوت <0-100>`
- `loop` / `repeat` / `كرر` / `عيد`

#### Utility Commands

- `come` / `تعال`
- `$help` / `اوامر`

---

## Events System

### Main Controller Events

#### **clientReady** (`ready.js`)

**Trigger**: Bot successfully connects to Discord

**Features**:

- Logs bot tag
- Enables stdin command execution
- Allows running shell commands via terminal input
- Useful for server management

**Example**:

```
> Running: ls
[OUTPUT]
file1.js
file2.js
```

#### **interactionCreate** (`interactionsLog.js`)

**Trigger**: Any interaction (button, slash command, select menu, modal)

**Purpose**: Comprehensive interaction logging

**Logs To**: Channel ID `1392949468458127431`

**Supported Interaction Types**:

- 🔘 Button Interaction
- 💬 Slash Command Interaction
- 📑 Select Menu Interaction
- 📝 Modal Submission

**Logged Information**:

- User who triggered
- Channel (or DM)
- Interaction ID
- All options/values/fields

**Format**: Uses Discord ContainerBuilder for rich formatting

#### **interactionCreate** (`mainInteractions.js`)

**Trigger**: Button click `add_bot` or Modal submit `add_bot`

**Purpose**: Legacy manual bot addition (owners only)

**Button Click Flow**:

1. Shows modal with fields:
   - Bot Token (required)
   - Voice Channel ID (required)
   - Bot Owner ID (required)
   - Subscription Duration (required)

**Modal Submit Flow**:

1. Validates duration format
2. Logs into bot temporarily
3. Checks if already in database
4. Adds to database with owner info
5. Creates subscription
6. Shows invite link
7. Notifies owner
8. Destroys temporary client

#### **messageCreate** (`add.js`)

**Trigger**: Message content equals "add" from owner

**Purpose**: Quick admin button to add bot

**Functionality**:

- Shows "Add new bot" button
- Button triggers modal flow

---

### Music Bot Events

#### **ready**

- Logs bot tag
- Sets up voice channel joining

#### **messageCreate**

- Filters bot messages
- Checks mention or voice channel context
- Parses commands
- Routes to handler

#### **interactionCreate**

- Routes button interactions
- Voice channel validation
- Defers reply for processing

#### **voiceStateUpdate**

- Triggered when bot joins/moves channels
- Saves new channel ID to database
- Prevents write spam with change detection

#### **disconnect** / **error**

- Cleanup procedures
- Remove from running registry
- Destroy client gracefully

---

## Music Playback Features

### DisTube Configuration

```javascript
{
  plugins: [
    new YoutubePlugin({ visitor_data, po_token }),
    new SoundCloudPlugin()
  ],
  emitNewSongOnly: true,
  emitAddSongWhenCreatingQueue: false,
  emitAddListWhenCreatingQueue: false
}
```

### Supported Sources

1. **YouTube**: Videos, playlists, live streams, shorts
2. **SoundCloud**: Tracks and playlists
3. **Direct URLs**: Any audio stream URL

### Queue System

#### Features

- Unlimited queue length
- First In First Out (FIFO)
- Repeat modes: Off, Song, Queue
- Shuffle support
- Autoplay mode
- Live progress tracking

#### Repeat Modes

- **0**: Repeat off
- **1**: Repeat current song (🔂)
- **2**: Repeat entire queue (🔁)

### Audio Features

#### Volume Control

- Range: 0% to 100%
- 10% increment buttons
- Manual setting via command

#### Seek Control

- Forward 10 seconds
- Rewind 10 seconds
- Preserves queue position

#### Playback States

- Playing
- Paused
- Stopped
- Disconnected

### Now Playing Display

#### Embed Fields

- 🎵 Song Title (with thumbnail)
- ⏱️ Progress (current / total)
- 🔊 Volume level
- 🔢 Queue position (current / total)
- 🔄 Repeat mode and autoplay status
- 👤 Requested by
- 📅 Timestamp
- 🖼️ Panel image attachment

#### Button Panel (3 Rows)

**Row 1: Playback Control**

- ⏪ Rewind 10s
- ⏸️/▶️ Pause/Resume
- ⏩ Forward 10s
- ⏭️ Skip

**Row 2: Modes & Info**

- 🔁 Repeat
- 🔀 Shuffle
- 🔂 Autoplay
- 📑 Queue Info

**Row 3: Volume & Stop**

- 🔉 Volume Down
- 🔊 Volume Up
- 🛑 Stop
- ℹ️ Info

#### Auto-Update

- Updates on pause/resume
- Shows correct button state
- Edits existing message instead of spam

---

## User Interface Components

### Embed Color Scheme

```javascript
Default Music: "#b98790"
Success: "#57F287" (Green)
Error: "#ED4245" (Red)
Warning: "#FEE75C" (Yellow)
Info: "#2b2d31" (Dark Gray)
Primary: "#5865F2" (Blurple)
```

### Modal Components

#### Dashboard Modals

##### Rename Modal

```
Title: "تغيير اسم البوت"
Fields:
  - new_name (Short input, 2-32 chars)
```

##### Avatar Modal

```
Title: "تغيير صورة البوت"
Fields:
  - new_avatar (Short input, URL required)
```

##### Extend Subscription Modal

```
Title: "تجديد الاشتراك"
Fields:
  - redeem_code_input (Short input, VAS-XXXX format)
```

##### New Bot Modal

```
Title: "تفعيل بوت جديد"
Fields:
  - redeem_code_input (Short input, VAS-XXXX format)
```

#### Admin Modals

##### Add Bot Modal (Legacy)

```
Title: "Add New Bot"
Fields:
  - token (Short input)
  - channelId (Short input)
  - ownerId (Short input)
  - duration (Short input)
```

### Select Menus

#### Bot Selection Menu

```
Custom ID: select_bot_dashboard
Placeholder: "Select a bot to manage..."
Options:
  - Label: Bot Name
  - Description: Status + Expiry
  - Value: ClientID
  - Emoji: 🤖 (active) or 🛑 (expired)
Max: 25 options (Discord limit)
```

#### Help Category Menu

```
Custom ID: help_menu
Placeholder: "📂 Select a category..."
Options:
  - Music & Playback (🎵)
  - User Dashboard (👤)
  - Admin & Stock (📦)
  - System Owner (👑)
Timeout: 5 minutes
```

### Button Builders

#### Standard Button Types

- **Primary**: Blurple (main actions)
- **Secondary**: Gray (toggles, info)
- **Success**: Green (confirmation, active states)
- **Danger**: Red (destructive actions)
- **Link**: External URLs

---

## Configuration & Settings

### Environment Variables

Although using st.db instead of .env for most config, the project supports dotenv for sensitive data.

### YouTube Authentication

#### visitor_data

**Purpose**: Identifies the visiting client to YouTube  
**Format**: Base64-encoded string  
**Example**: `Cgt4X21Uc3BDQ2dZcyimnuvKBjIKCgJKTxIEGgAgFg%3D%3D`

#### po_token

**Purpose**: Proof of Origin token for enhanced YouTube access  
**Format**: Base64-encoded string with signature  
**Example**: `MlMppu-dJb9_Jimavqs7TKvtzFrBWwN1W6478jkgie9PZJuFVkBxucvBkcgr8cx8UWvR5VjaF-kBNmxkUIRpUQsPps5Au7mlxm3QgoeSqy6e1StZWg==`

**Acquisition**:

- Obtained from authenticated YouTube session
- Periodically needs renewal
- Prevents "Sign in to confirm" errors

### Default Settings

```javascript
// Music embed color
const defaultColor = "#b98790";

// Panel image path
const panelPath = resolve(__dirname, "../assets/panel.png");

// Monitoring intervals
Bot Monitor: 30 seconds
Subscription Monitor: 1 hour
Voice Monitor: 5 seconds

// Timeout durations
Dashboard Collector: 5 minutes
Modal Submit: 1 minute
```

### Permission Requirements

#### Main Controller Bot

```javascript
intents: [Object.keys(GatewayIntentBits)]; // All intents
```

#### Music Bots

```javascript
intents: [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.MessageContent,
  GatewayIntentBits.GuildVoiceStates,
  GatewayIntentBits.GuildMembers,
];
```

**OAuth2 Scopes**: `bot` + `applications.commands`  
**Permissions**: Administrator (8)

---

## Assets & Media

### Panel Image (`panel.png`)

**Location**: `src/assets/panel.png`  
**Usage**: Attached to now playing embeds  
**Size**: 70,926 bytes  
**Format**: PNG  
**Purpose**: Visual branding for music player interface

**Implementation**:

```javascript
const panelAttachment = new AttachmentBuilder(panelPath, {
  name: "panel.png",
});

embed.setImage("attachment://panel.png");

message.send({
  embeds: [embed],
  files: [panelAttachment],
});
```

---

## Error Handling & Edge Cases

### YouTube Errors

#### "Sign in to confirm" Error

**Cause**: YouTube's bot detection  
**Solution**:

- Custom YoutubePlugin with po_token
- WEB_EMBEDDED client type
- Custom eval shimming

**User Message**:

```
⚠️ **خطأ في تشغيل يوتيوب:** يبدو أن خوادم يوتيوب تحظر الروبوت.
يرجى محاولة استخدام **روابط SoundCloud** كحل مؤقت!
```

### Bot Management Errors

#### Duplicate Bot Prevention

- Checks if token already exists before adding
- Returns error: "This bot is already registered"

#### Invalid Token

- Catches login errors
- Returns: "An error occurred while connecting to the bot"

#### Subscription Expired

- Bot won't start if subscription invalid
- Owner receives notification
- Bot removed from running registry

### Command Errors

#### Invalid Duration Format

**Regex**: `/^(\d+)(mo|h|m|d|w|y)$/i`  
**Error**: "Invalid duration format. Use: 1h, 1m, 1d, 1w, 1mo, 1y"

#### User Not in Voice Channel

**Error**: "❌ | يجب أن تكون في قناة صوتية!"

#### User in Different Voice Channel

**Error**: "❌ | يجب أن تكون في نفس القناة الصوتية معي!"

#### No Queue Active

**Error**: "❌ | لا يوجد شيء يعمل حالياً!"

### Stock Management Errors

#### Out of Stock

**Message**: "⚠️ عذراً، نفذت كمية البوتات المتاحة حالياً. يرجى التواصل مع الإدارة."

**Prevention**:

- Stock check before modal display
- Code refund logic (commented, needs implementation)

---

## Multi-Language Support

### Supported Languages

1. **Arabic (عربي)**: Primary language for user-facing messages
2. **English**: Secondary, used in technical contexts

### Examples

#### Arabic Commands

```
شغل - play
تخطي - skip
إيقاف - stop
وقف - pause
استمر - resume
صوت - volume
معلومات - queue
الان - nowplaying
كرر - loop
عيد - repeat
تعال - come
اوامر - help
```

#### Mixed Language Embeds

- Titles and headers: Arabic or English
- Field names: Emoji + Arabic/English
- Error messages: Arabic for users, English for logs

---

## Monitoring & Logging

### Console Logging

#### Startup Logs

```
🚀 Main controller started successfully!
🔄 Initializing Bot Manager...
🧹 Clearing stale running bots data...
🚀 Starting X bots...
✅ Music Bot <tag> is online!
✅ Bot Manager initialized successfully!
```

#### Runtime Logs

```
✅ Bot <clientId> started successfully
🔄 Restarting bot <clientId>...
🛑 Bot <clientId> subscription expired and has been removed
💾 Saved new voice channel for <clientId>: <channelId>
```

#### Error Logs

```
❌ Failed to start bot <clientId>: <error>
❌ Error creating bot: <error>
❌ Failed to notify owner <ownerId>: <error>
DisTube Error: <error>
```

### Notification Logging

```
✅ Notification sent to owner <ownerId>
❌ Failed to notify owner <ownerId>: <error>
```

### Database Logging

```
✅ Subscription created for bot <botId> with duration <duration>
✅ Subscription updated for bot <botId> with new duration <duration>
🗑️ Subscription deleted for bot <botId>
```

---

## Process Management

### Graceful Shutdown

**Signals Handled**: `SIGINT`, `SIGTERM`

**Shutdown Process**:

1. Log shutdown message
2. Stop all running music bots
3. Disconnect main controller
4. Exit with code 0

```javascript
process.on("SIGINT", async () => {
  console.log("🛑 Shutting down gracefully...");
  await botManager.stopAllBots();
  process.exit(0);
});
```

### Error Handling

**Unhandled Rejection**:

```javascript
process.on("unhandledRejection", (error) => {
  console.error("Unhandled Rejection:", error);
});
```

**Uncaught Exception**:

```javascript
process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
});
```

**Uncaught Exception Monitor**:

```javascript
process.on("uncaughtExceptionMonitor", (error) => {
  console.error("Uncaught Exception Monitor:", error);
});
```

---

## Architecture Patterns

### Separation of Concerns

1. **Database Layer** (`Database/index.js`)

   - JSON file abstraction
   - Database exports

2. **Service Layer** (`Services/`)

   - Business logic
   - Data manipulation
   - External API integration

3. **Command Layer** (`Commands/`)

   - User input handling
   - Permission checks
   - Response formatting

4. **Event Layer** (`Events/`)

   - Discord event handling
   - Event routing
   - Logging

5. **Utility Layer** (`Utils/`)
   - Helper functions
   - Validators
   - Formatters

### Design Patterns Used

#### Singleton Pattern

- BotManager instance
- Service classes (static methods)

#### Observer Pattern

- Discord event listeners
- DisTube event handlers

#### Factory Pattern

- Bot client creation
- Song/Playlist object creation

#### Service Pattern

- Encapsulated business logic
- Reusable methods
- Stateless operations

---

## Security Considerations

### Token Security

**Issue**: Bot tokens stored in plain JSON  
**Risk**: High - compromise of database file exposes all tokens  
**Mitigation**:

- File system permissions
- Backup encryption
- Access control

### Permission Validation

**Owner-Only Commands**:

```javascript
const owners = await Config.get("owners");
if (!owners.includes(interaction.user.id)) {
  return interaction.reply({
    content: "❌ | You don't have permission",
    ephemeral: true,
  });
}
```

**Voice Channel Validation**:

```javascript
if (!voiceChannel) {
  return interaction.reply({
    embeds: [
      new EmbedBuilder().setDescription("❌ | يجب أن تكون في قناة صوتية!"),
    ],
    flags: 64, // Ephemeral
  });
}
```

### Input Validation

#### Duration Validation

- Regex pattern enforcement
- Prevents injection attacks

#### Code Validation

- Prefix checking (VAS-)
- Length validation
- Status checking

#### Volume Validation

```javascript
if (volume < 0 || volume > 100) {
  return message.reply({
    embeds: [
      new EmbedBuilder().setDescription("❌ | الصوت يجب أن يكون بين 0 و 100!"),
    ],
  });
}
```

---

## Performance Optimizations

### Database Caching

- In-memory bot registry (`Map`)
- Reduces file I/O operations

### Event Debouncing

- voiceStateUpdate writes only on actual changes
- Prevents database spam

### Batch Operations

- Promise.all for concurrent fetches
- Efficient multi-bot startup

### Resource Cleanup

- Proper client destruction
- Map/Set cleanup on bot stop
- Registry synchronization

### Monitoring Intervals

- Balanced timing (30s bot, 1h sub, 5s voice)
- Prevents excessive checks
- Timely issue detection

---

## Known Limitations & Issues

### 1. Plain Text Token Storage

**Issue**: Tokens stored in JSON without encryption  
**Impact**: Security risk if file system compromised  
**Workaround**: Strict file permissions

### 2. No Database Transaction Support

**Issue**: st.db doesn't support atomic transactions  
**Impact**: Race conditions in concurrent operations  
**Workaround**: Sequential operations where needed

### 3. Limited Scalability

**Issue**: JSON database locks on writes  
**Impact**: Performance degradation with 50+ bots  
**Solution**: Migrate to proper database (MongoDB, PostgreSQL)

### 4. No Backup System

**Issue**: No automated database backups  
**Impact**: Data loss risk  
**Solution**: Implement periodic backup script

### 5. YouTube Reliance

**Issue**: Dependent on po_token validity  
**Impact**: Service disruption if YouTube changes API  
**Solution**: Fallback to SoundCloud, support multiple sources

---

## Future Enhancement Ideas

### Database Migration

- Move to MongoDB or PostgreSQL
- Implement connection pooling
- Add query optimization

### Authentication System

- Encrypt bot tokens at rest
- Implement token rotation
- Use environment variables for main token

### Advanced Analytics

- Track playback statistics
- User engagement metrics
- Popular songs/playlists

### Web Dashboard

- Web-based bot management
- Real-time status monitoring
- Analytics visualization

### Advanced Permissions

- Role-based access control
- Per-bot manager system
- Whitelist/blacklist features

### Queue Persistence

- Save queue state on restart
- Resume playback
- Queue export/import

### Multi-Instance Support

- Clustered deployment
- Load balancing
- Redis-based state sharing

---

## Testing Checklist

### ✅ Bot Provisioning

- [ ] New bot creation via dashboard
- [ ] Token claiming from stock
- [ ] Subscription creation
- [ ] Owner notification
- [ ] Bot auto-start

### ✅ Subscription Management

- [ ] Code redemption
- [ ] Subscription extension
- [ ] Expiry detection
- [ ] Auto-shutdown on expiry
- [ ] Expiry notification

### ✅ Music Playback

- [ ] YouTube video playback
- [ ] YouTube playlist import
- [ ] SoundCloud playback
- [ ] Search functionality
- [ ] Queue management
- [ ] Volume control
- [ ] Repeat modes
- [ ] Autoplay
- [ ] Shuffle

### ✅ Voice Management

- [ ] Auto-join on startup
- [ ] Persistent voice channel
- [ ] Manual summon (come)
- [ ] Disconnect handling
- [ ] Reconnection

### ✅ UI Components

- [ ] Dashboard navigation
- [ ] Bot selection menu
- [ ] Rename modal
- [ ] Avatar modal
- [ ] Redeem modal
- [ ] Help menu
- [ ] Button interactions

### ✅ Admin Functions

- [ ] Stock management
- [ ] Code generation
- [ ] Code deletion
- [ ] Bot restart
- [ ] Bot removal
- [ ] Subscription adjust

### ✅ Error Handling

- [ ] Invalid code
- [ ] Expired subscription
- [ ] Out of stock
- [ ] Invalid duration
- [ ] YouTube errors
- [ ] Permission errors

---

## Migration Plan to New Version

### Phase 1: Database Setup

1. Analyze current JSON structure
2. Design new database schema
3. Create migration scripts
4. Test data integrity

### Phase 2: Core Services

1. Implement SubscriptionService
2. Implement RedeemService
3. Implement TokenService
4. Implement NotificationService

### Phase 3: Bot Management

1. Port BotManager logic
2. Port BotHandlers
3. Implement YouTube plugin
4. Test voice persistence

### Phase 4: Commands

1. Migrate slash commands
2. Implement dashboard
3. Implement admin commands
4. Test all interactions

### Phase 5: UI/UX

1. Create embed templates
2. Implement modal builders
3. Add button handlers
4. Test multi-language support

### Phase 6: Testing & Deployment

1. Unit tests
2. Integration tests
3. Load testing
4. Gradual rollout

---

## Dependencies Reference

### Production Dependencies

| Package             | Version  | Purpose                  |
| ------------------- | -------- | ------------------------ |
| discord.js          | ^14.23.2 | Discord API wrapper      |
| distube             | ^5.0.7   | Music playback framework |
| commandkit          | custom   | Command handling         |
| st.db               | ^7.2.10  | JSON database            |
| moment              | ^2.30.1  | Date/time manipulation   |
| youtubei.js         | ^16.0.0  | YouTube API bypass       |
| @discordjs/voice    | ^0.19.1  | Voice connection         |
| @discordjs/opus     | ^0.10.0  | Audio encoding           |
| @distube/soundcloud | ^2.0.4   | SoundCloud plugin        |
| ffmpeg-static       | ^5.2.0   | Audio processing         |

---

## Conclusion

This document contains every detail, feature, and implementation from the old version. Use this as a **complete reference** when rebuilding the system. Every class, method, command, event, UI component, and configuration has been documented for accurate reimplementation.

**Last Updated**: 2026-01-06  
**Documented By**: AI Assistant  
**Purpose**: Complete feature preservation for remake project
