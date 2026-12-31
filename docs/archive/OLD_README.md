# Ultimate Music Controller ReMake

## 🎯 Architecture Overview

This is a **complete rebuild** of the Ultimate Music Controller with a modern, scalable, class-based architecture.

### New Architecture

```
Main Controller (Central Hub)
     │
     ├── Manages Global Subscriptions
     ├── Monitors Sub-Controllers
     └── Handles Admin Operations
          │
          ├── Sub-Controller (Server 1)
          │    ├── Music Bot 1
          │    ├── Music Bot 2
          │    └── Music Bot N
          │
          ├── Sub-Controller (Server 2)
          │    ├── Music Bot 1
          │    └── Music Bot N
          │
          └── Sub-Controller (Server N)
               └── Music Bots...
```

### Key Differences from Old Version

| Old Version                        | New Version                                    |
| ---------------------------------- | ---------------------------------------------- |
| Single controller manages all bots | Main Controller + Sub-Controllers architecture |
| All bots in one system             | One Sub-Controller per server                  |
| Flat structure                     | Class-based, modular design                    |
| Limited scalability                | Highly scalable, distributed                   |

---

## 📁 Project Structure

```
src/
├── MainController/               # Main Controller (Central Hub)
│   ├── index.js                 # Entry point with banner
│   ├── MainController.js        # Core orchestrator class
│   ├── managers/                # Manager classes
│   │   ├── SubscriptionManager.js   # Subscription CRUD & monitoring
│   │   └── SubControllerManager.js  # Sub-controller coordination
│   └── services/                # Service classes
│       └── NotificationService.js   # User notifications
│
├── SubController/               # Sub-Controller (Per Server) - Coming Next
│   ├── SubController.js
│   ├── managers/
│   │   ├── BotManager.js
│   │   └── ServerSubscriptionManager.js
│   └── handlers/
│       ├── CommandHandler.js
│       └── EventHandler.js
│
├── shared/                      # Shared utilities & services
│   ├── database/
│   │   └── DatabaseService.js   # Database abstraction layer
│   └── utils/
│       ├── constants.js         # Application constants
│       ├── helpers.js           # Helper functions
│       └── logger.js            # Logging utility
│
├── config/
│   └── config.js               # Centralized configuration
│
└── database/
    └── data/                   # JSON database files
        ├── config.json
        ├── subscriptions.json
        ├── subcontrollers.json
        ├── codes.json
        ├── tokens.json
        └── logs.json
```

---

## 🚀 Main Controller Features

### ✅ Implemented

#### **Subscription Management**

- ✅ Create subscriptions
- ✅ Extend subscriptions
- ✅ Check subscription validity
- ✅ Expire subscriptions
- ✅ Get subscriptions by bot/server/user
- ✅ Automatic expiration monitoring (1 hour interval)
- ✅ Expiration warnings (7 days before)

#### **Sub-Controller Management**

- ✅ Register/unregister sub-controllers
- ✅ Health monitoring (30 second heartbeat)
- ✅ Command queue system
- ✅ Start/stop/restart bot commands
- ✅ Offline detection

#### **Core Services**

- ✅ Database abstraction layer (st.db)
- ✅ Professional logger with colors & levels
- ✅ User notification system (DMs)
- ✅ Graceful shutdown handling

#### **Utilities**

- ✅ Duration parsing & formatting
- ✅ Time remaining calculations
- ✅ Discord ID validation
- ✅ Retry with exponential backoff
- ✅ Deep object cloning
- ✅ Debounce functions

---

## 📊 Database Schema

### `subscriptions.json`

```json
{
  "list": [
    {
      "id": "sub_timestamp_botId",
      "botId": "123456789",
      "serverId": "987654321",
      "ownerId": "111222333",
      "startDate": "ISO timestamp",
      "endDate": "ISO timestamp",
      "duration": "1mo",
      "status": "active|expired|suspended",
      "createdAt": "ISO timestamp",
      "updatedAt": "ISO timestamp"
    }
  ]
}
```

### `subcontrollers.json`

```json
{
  "list": [
    {
      "serverId": "987654321",
      "status": "online|offline|starting|error",
      "registeredAt": "ISO timestamp",
      "lastHeartbeat": "ISO timestamp",
      "config": {},
      "bots": ["botId1", "botId2"],
      "stats": {}
    }
  ],
  "commands": {
    "serverId": [
      {
        "id": "cmd_xxx",
        "type": "START_BOT|STOP_BOT|RESTART_BOT|SHUTDOWN",
        "botId": "123456789",
        "status": "pending|completed|failed",
        "timestamp": "ISO timestamp"
      }
    ]
  }
}
```

---

## 🔧 Configuration

### Environment Setup

1. **Set Bot Token** in `database/data/config.json`:

```json
{
  "token": "YOUR_MAIN_CONTROLLER_BOT_TOKEN",
  "owners": ["YOUR_DISCORD_USER_ID"],
  "color": "#2b2d31"
}
```

2. **Install Dependencies**:

```bash
npm install
```

3. **Run Development Mode**:

```bash
npm run dev
```

4. **Run Production Mode**:

```bash
npm start
```

---

## 🎨 Code Standards

### Class-Based Design

- All major components are classes
- Clear separation of concerns
- Single Responsibility Principle

### Async/Await

- All asynchronous operations use async/await
- Proper error handling with try-catch

### Logging

- Structured logging with levels (DEBUG, INFO, WARN, ERROR)
- Module-based logging for traceability
- Color-coded output for better readability

### Error Handling

- Graceful error handling at all levels
- Proper error propagation
- User-friendly error messages

---

## 📝 Development Guidelines

### Adding New Features

1. **Create a new manager/service class** in appropriate directory
2. **Initialize in MainController** during startup
3. **Add shutdown logic** for graceful cleanup
4. **Update documentation** in this README

### Code Style

- Use ES6+ features (classes, arrow functions, destructuring)
- Use descriptive variable names
- Add JSDoc comments for all public methods
- Keep functions small and focused
- Use constants for magic values

---

## 🔍 Monitoring & Health Checks

### Subscription Monitoring

- **Interval**: 1 hour
- **Checks**: Expired subscriptions
- **Actions**:
  - Mark as expired
  - Stop bot via sub-controller
  - Notify owner

### Sub-Controller Health Monitoring

- **Interval**: 30 seconds
- **Timeout**: 60 seconds (heartbeat)
- **Actions**:
  - Mark as offline if no heartbeat
  - ~~Notify admin (TODO)~~

---

## 🚧 Next Steps

### Phase 2: Sub-Controller Implementation

- [ ] Create SubController class
- [ ] Implement BotManager (per server)
- [ ] Implement music playback handlers
- [ ] Implement command processing
- [ ] Connect to Main Controller via commands

### Phase 3: Commands & UI

- [ ] Dashboard command
- [ ] Redeem command
- [ ] Admin commands (codes, stock, bots)
- [ ] Help system

### Phase 4: Music Features

- [ ] DisTube integration
- [ ] YouTube/SoundCloud support
- [ ] Queue management
- [ ] Voice channel persistence

---

## 💡 Tips & Tricks

### Debugging

Access the Main Controller instance in Node REPL:

```javascript
global.mainController.getStatistics();
```

### Changing Log Level

Edit `src/config/config.js`:

```javascript
LOGGING: {
    LEVEL: 'debug', // debug, info, warn, error
}
```

### Database Direct Access

```javascript
import DatabaseService from "./src/shared/database/DatabaseService.js";
await DatabaseService.initialize();
const subs = await DatabaseService.get("subscriptions", "list");
```

---

## 📄 License

ISC

---

**Built with ❤️ using modern JavaScript and best practices**
