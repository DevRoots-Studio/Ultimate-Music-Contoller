# Ultimate Music Controller ReMake - System Documentation

Welcome to the comprehensive analysis and documentation of the **Ultimate Music Controller ReMake**. This project is a sophisticated, multi-bot Discord music system designed for high performance, scalability, and ease of use.

## 📖 Table of Contents

1. [Project Overview](#project-overview)
2. [System Architecture](#system-architecture)
3. [Component Analysis](#component-analysis)
   - [Main Controller](#main-controller)
   - [Sub-Controller](#sub-controller)
   - [Music Bot](#music-bot)
4. [Shared Infrastructure](#shared-infrastructure)
5. [Configuration Deep Dive](#configuration-deep-dive)
6. [Command Reference](#command-reference)
7. [Event System](#event-system)
8. [Setup & Installation](#setup--installation)
9. [Advanced Features](#advanced-features)

---

## 🚀 Project Overview

The Ultimate Music Controller is a centralized system to manage multiple Discord music bots (Music Bots) across various servers. It features a licensing system, a user dashboard, and a robust backend designed to handle memory spikes and ensure bot availability.

---

## 🏗️ System Architecture

The system is divided into three primary layers:

### 1. Main Controller

The "Brain" of the operation. It handles:

- **Subscription Management**: Tracks which users own which bots and when they expire.
- **License Management**: Generates and validates license codes for bot creation/extension.
- **Bot Profile Management**: Handles bot names, avatars, and settings.
- **Centralized API/IPC**: Coordinates with Sub-Controllers to start/stop bots.
- **Dashboard**: A user-facing Discord interface for managing their purchased bots.

### 2. Sub-Controller

The "Worker" manager. In this version, it runs locally within the same process but is architected to be separable. It:

- **Manages Bot Lifecycles**: Starts, stops, and restarts Music Bot instances.
- **Startup Strategies**: Implements Parallel, Sequential, and Batched startup to prevent memory crashes.
- **Health Monitoring**: Periodically reports bot status back to the Main Controller.

### 3. Music Bot

The "Performer". Each Music Bot is a standalone Discord client that:

- **Plays Music**: Powered by `DisTube` and `YouTubePlugin`.
- **Dynamic Loading**: Loads commands, events, and buttons recursively.
- **Leader Election**: Intelligent logic ensures only one bot responds in multi-bot servers based on voice channel affinity or ID priority.

---

## 🧩 Component Analysis

### Main Controller Details

- **Managers**:
  - `SubscriptionManager`: CRUD operations for subscriptions, expiry monitoring.
  - `LicenseManager`: Handles license code generation and usage tracking.
  - `BotProfileManager`: Manages bot identity (name, avatar, prefix).
  - `TokenManager`: Centralized storage for bot Discord tokens.
  - `SubControllerManager`: Orchestrates communication with the local Sub-Controller.
- **Services**:
  - `NotificationService`: Sends DM alerts for expiry, extensions, and errors.
- **Framework**: Uses `CommandKit` for easy command and event registration.

### Sub-Controller Details

- **Startup Modes**:
  - `parallel`: Fires all bots at once (Fast but memory-intensive).
  - `sequential`: Starts one bot, waits for it to be ready, then starts the next (Safest).
  - `batched`: Starts bots in small groups (Balanced).
- **BotManager**: Maintains a `Map` of active bot instances.

### Music Bot Details

- **Leadership Logic**:
  - **Global Commands**: The bot with the lowest ID among online bots responds.
  - **Voice Commands**: Priority goes to the bot already in the user's voice channel. If none are in, the lowest ID "free" bot takes the request.
- **Voice Management**:
  - **Recovery**: Automatically rejoins its assigned channel if disconnected.
  - **Auto-Return**: If a bot is in a "Temporary" channel and it becomes empty, the bot returns to its "Permanent" channel.

---

## 🛠️ Shared Infrastructure

Located in `src/shared`:

- **Database (`st.db`)**: A high-performance JSON-based database driver (previously Sequelize/SQLite). Uses helper functions for easy data access.
- **Logger**: A customized chalk-based logger with prefixes and status methods (`success`, `failure`, `custom`).
- **YouTube Plugin**: A custom plugin for DisTube to handle YouTube playback reliably.
- **Helpers**: Utility functions for time formatting, duration parsing, and expiry checks.

---

## ⚙️ Configuration Deep Dive (`src/config/config.js`)

| Category        | Setting                       | Description                                                    |
| :-------------- | :---------------------------- | :------------------------------------------------------------- |
| **Monitoring**  | `SUBSCRIPTION_CHECK_INTERVAL` | Frequency of checking for expired subscriptions (Default: 1h). |
| **Database**    | `DRIVER`, `BASE_PATH`         | Controls the storage engine and data file location.            |
| **Discord**     | `PRESENCE`                    | Configures rotating activities for the Main Controller.        |
| **Permissions** | `OWNER_IDS`                   | List of Discord IDs with full system access.                   |
| **Startup**     | `MODE`                        | Choice of `parallel`, `sequential`, or `batched`.              |
|                 | `BATCH_SIZE` / `DELAY`        | Fine-tuning for batched/sequential modes.                      |

---

## ⌨️ Command Reference

### Main Controller Commands

| Command                 | Type  | Permissions | Description                                                        |
| :---------------------- | :---- | :---------- | :----------------------------------------------------------------- |
| `/controller bots list` | Slash | **Owner**   | Lists all registered bots, their status, and expiry.               |
| `/generate`             | Slash | **Owner**   | Generates a new license code for bot creation/extension.           |
| `/redeem <code>`        | Slash | Public      | Uses a license code to create a new bot or extend an existing one. |
| `/dashboard`            | Slash | Public      | Opens the management menu for a user's bots.                       |
| `/ping`                 | Slash | Public      | Checks the controller's latency.                                   |

### Music Bot Commands (Prefix)

| Command      | Aliases    | Scope  | Description                                |
| :----------- | :--------- | :----- | :----------------------------------------- |
| `play`       | `p`, `شغل` | Voice  | Plays a song from URL or search term.      |
| `stop`       | `s`, `وقف` | Voice  | Stops playback and clears the queue.       |
| `pause`      | -          | Voice  | Pauses the current song.                   |
| `resume`     | -          | Voice  | Resumes the current song.                  |
| `skip`       | `n`        | Voice  | Skips to the next song.                    |
| `nowplaying` | `np`       | Voice  | Displays current song details.             |
| `loop`       | `l`        | Voice  | Toggles repeat mode (off, song, queue).    |
| `shuffle`    | -          | Voice  | Shuffles the current queue.                |
| `volume`     | `vol`      | Voice  | Sets playback volume (1-100).              |
| `queue`      | `q`        | Voice  | Shows the current song queue.              |
| `autoplay`   | `ap`       | Voice  | Toggles automatic song suggestions.        |
| `come`       | -          | Voice  | Summons the bot to your voice channel.     |
| `leave`      | -          | Voice  | Forces the bot to leave the voice channel. |
| `ping`       | -          | Global | Checks the bot's latency.                  |

---

## 📡 Event System

### Main Controller Events

| Event               | Trigger        | Action                                           |
| :------------------ | :------------- | :----------------------------------------------- |
| `clientReady`       | Startup        | Initializes rotation, checks subscriptions.      |
| `interactionCreate` | Command/Button | Routes to `dashboardHandler` or `redeemHandler`. |

### Music Bot Events

#### Discord Events

| Event              | Trigger        | Action                                                |
| :----------------- | :------------- | :---------------------------------------------------- |
| `clientReady`      | Bot login      | Resets state, joins persistent channel.               |
| `messageCreate`    | New message    | Checks leadership, executes command.                  |
| `voiceStateUpdate` | Voice movement | Handles recovery and auto-return from empty channels. |

#### DisTube Events

| Event      | Trigger        | Action                                     |
| :--------- | :------------- | :----------------------------------------- |
| `playSong` | Song starts    | Updates Discord presence and voice status. |
| `addSong`  | Song queued    | Notifies channel of addition.              |
| `finish`   | Queue ends     | Clears status, potentially leaves channel. |
| `error`    | Playback error | Logs detail and notifies the text channel. |

---

## 🛠️ Setup & Installation

### 1. Requirements

- Node.js v18.x or higher
- Discord Bot Tokens (1 for Controller, X for Music Bots)
- FFmpeg installed on host (for audio processing)

### 2. Configuration

1. Populate `src/config/config.js` with owner IDs.
2. Ensure `src/database/data` folder exists.
3. Add the Main Controller token to the database via first-run automated setup or manual entry.

### 3. Running

```bash
npm install
npm run dev # for development with nodemon
# OR
node index.js
```

---

## ✨ Advanced Features

### 1. Leader Election (Multi-Bot Support)

The system is designed so that multiple music bots can exist in one server without "fighting" over commands.

- **Affinity**: If you are in a voice channel with Bot A, only Bot A responds.
- **Greediness**: If no bot is in your channel, the lowest ID available bot takes the job.

### 2. Startup Optimization

To handle servers with 100+ bots, the `batched` and `sequential` modes prevent the huge RAM spike that occurs when too many Discord clients login at once.

### 3. Auto-Join & Recovery

Bots are highly resilient. If the system restarts or the bot is kicked from a channel, it will attempt to return to its "Permanent Channel" if configured.

### 4. Dynamic Presence

The Main Controller's presence rotates through system stats (RAM usage, online bots, active subscriptions), providing real-time health monitoring at a glance.

### 5. Subscription & Data Migration

A powerful feature found in the Dashboard allows users to update their bot's **Client ID** and **Token** without losing their data.

- **Conflict Handling**: If a user enters a token already used by another ID, the system offers to "Transfer" the data (time remaining, prefix, settings) from the old ID to the new one.
- **Process**: The `TokenManager` automatically updates the Subscription list, the Bot Profiles, and the Token storage in one unified operation.

---

_Generated by Antigravity AI - System Analysis 2.0_
