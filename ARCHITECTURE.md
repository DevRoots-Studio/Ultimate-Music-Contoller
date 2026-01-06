# System Architecture

## 🏗️ High-Level Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    MAIN CONTROLLER                          │
│                  (Central Coordination)                     │
│                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌─────────────────┐  │
│  │ Subscription │  │SubController │  │  Notification   │  │
│  │   Manager    │  │   Manager    │  │    Service      │  │
│  └──────────────┘  └──────────────┘  └─────────────────┘  │
│         │                  │                    │          │
│         └──────────────────┴────────────────────┘          │
│                           │                                │
└───────────────────────────┼────────────────────────────────┘
                            │
                            │ (Communication via DB Commands)
                            │
        ┌───────────────────┴───────────────────┐
        │                                       │
        ▼                                       ▼
┌─────────────────┐                   ┌─────────────────┐
│ SUB-CONTROLLER  │                   │ SUB-CONTROLLER  │
│   (Server 1)    │                   │   (Server 2)    │
│                 │                   │                 │
│ ┌─────────────┐ │                   │ ┌─────────────┐ │
│ │Bot Manager  │ │                   │ │Bot Manager  │ │
│ └─────────────┘ │                   │ └─────────────┘ │
│        │        │                   │        │        │
│        │        │                   │        │        │
│   ┌────┴────┐   │                   │   ┌────┴────┐   │
│   │         │   │                   │   │         │   │
│   ▼         ▼   │                   │   ▼         ▼   │
│ ┌───┐    ┌───┐ │                   │ ┌───┐    ┌───┐ │
│ │Bot│    │Bot│ │                   │ │Bot│    │Bot│ │
│ │ 1 │    │ 2 │ │                   │ │ 1 │    │ 2 │ │
│ └───┘    └───┘ │                   │ └───┘    └───┘ │
└─────────────────┘                   └─────────────────┘
```

---

## 📦 Component Breakdown

### Main Controller Components

```
MainController
├── Managers
│   ├── SubscriptionManager
│   │   ├── Create/Update/Delete subscriptions
│   │   ├── Monitor expirations (1 hour interval)
│   │   ├── Send expiration warnings
│   │   └── Trigger bot stops via Sub-Controllers
│   │
│   └── SubControllerManager
│       ├── Register/Unregister Sub-Controllers
│       ├── Health monitoring (30s heartbeat)
│       ├── Command queue management
│       └── Bot control (start/stop/restart)
│
├── Services
│   └── NotificationService
│       ├── Send DMs to users
│       ├── Bot creation notifications
│       ├── Subscription expiry alerts
│       └── Extension confirmations
│
└── Database
    └── DatabaseService
        ├── Abstraction layer for st.db
        ├── Connection management
        └── CRUD operations
```

---

## 🔄 Data Flow

### Subscription Creation Flow

```
User → Main Controller
         │
         ├─→ SubscriptionManager.createSubscription()
         │       │
         │       ├─→ DatabaseService.push('subscriptions')
         │       └─→ Returns subscription object
         │
         ├─→ SubControllerManager.startBotInServer()
         │       │
         │       └─→ Send START_BOT command to Sub-Controller
         │
         └─→ NotificationService.notifyBotCreated()
                 │
                 └─→ Send DM to user
```

### Subscription Expiry Flow

```
Timer (1 hour) → SubscriptionManager
                      │
                      ├─→ getExpiredSubscriptions()
                      │       │
                      │       └─→ Find expired subs in DB
                      │
                      ├─→ expireSubscription(botId)
                      │       │
                      │       ├─→ Update status to 'expired'
                      │       └─→ Signal Sub-Controller to stop bot
                      │
                      └─→ NotificationService.notifyExpired()
                              │
                              └─→ Send DM to user
```

### Bot Control Flow

```
Admin Command → Main Controller
                     │
                     └─→ SubControllerManager
                             │
                             ├─→ Find Sub-Controller for server
                             │
                             └─→ _sendCommandToSubController()
                                     │
                                     └─→ Write to DB commands queue
                                             │
                                             └─→ Sub-Controller polls queue
                                                     │
                                                     └─→ Execute command
```

---

## 🗄️ Database Architecture

```
database/data/
│
├── config.json
│   └── { token, owners, color, ... }
│
├── subscriptions.json
│   └── { list: [Subscription Objects] }
│
├── subcontrollers.json
│   ├── list: [SubController Objects]
│   └── commands: { serverId: [Command Objects] }
│
├── codes.json
│   └── { list: [Code Objects] }
│
├── tokens.json
│   └── { stock: [Token Strings] }
│
└── logs.json
    └── { entries: [Log Objects] }
```

---

## 🔐 Security Layers

```
┌─────────────────────────────────────────┐
│         Permission Checks               │
│  ┌───────────────────────────────────┐  │
│  │  Owner-Only Commands              │  │
│  │  (via Config.PERMISSIONS.OWNERS)  │  │
│  └───────────────────────────────────┘  │
└─────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────┐
│       Subscription Validation           │
│  ┌───────────────────────────────────┐  │
│  │  Check expiry before actions      │  │
│  │  Verify bot ownership             │  │
│  └───────────────────────────────────┘  │
└─────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────┐
│          Error Handling                 │
│  ┌───────────────────────────────────┐  │
│  │  Try-catch at every level         │  │
│  │  Graceful degradation             │  │
│  │  User-friendly error messages     │  │
│  └───────────────────────────────────┘  │
└─────────────────────────────────────────┘
```

---

## 📡 Communication Protocol

### Main Controller ↔ Sub-Controller

**Method**: Database-based message queue

```
┌────────────────┐         ┌─────────────────┐
│ Main Controller│         │ Sub-Controller  │
└────────┬───────┘         └────────┬────────┘
         │                          │
         │ 1. Write command to DB   │
         │─────────────────────────>│
         │                          │
         │                          │ 2. Poll DB for commands
         │                          │    (every 10s)
         │                          │
         │                          │ 3. Process command
         │                          │
         │                          │ 4. Update status
         │<─────────────────────────│
         │                          │
         │ 5. Send heartbeat        │
         │<─────────────────────────│
         │                          │
```

**Command Structure:**

```javascript
{
  id: "cmd_timestamp_random",
  type: "START_BOT|STOP_BOT|RESTART_BOT|SHUTDOWN",
  botId: "123456789",
  status: "pending|completed|failed",
  timestamp: "ISO date",
  result: "success message or error"
}
```

---

## 🎯 Scalability Design

### Horizontal Scaling

```
                  ┌─────────────────┐
                  │ Main Controller │
                  └────────┬────────┘
                           │
         ┌─────────────────┼─────────────────┐
         │                 │                 │
         ▼                 ▼                 ▼
 ┌──────────────┐  ┌──────────────┐  ┌──────────────┐
 │Sub-Controller│  │Sub-Controller│  │Sub-Controller│
 │  (Server 1)  │  │  (Server 2)  │  │  (Server N)  │
 │              │  │              │  │              │
 │ 50 Bots Max  │  │ 50 Bots Max  │  │ 50 Bots Max  │
 └──────────────┘  └──────────────┘  └──────────────┘
```

**Benefits:**

- Each server isolated
- Failure in one server doesn't affect others
- Easy to add new servers
- Distribute load across multiple processes

---

## 🧩 Plugin Architecture (Future)

```
Main Controller
    │
    └── Plugin Manager
            ├── Music Sources Plugin
            │   ├── YouTube
            │   ├── SoundCloud
            │   ├── Spotify (future)
            │   └── Custom streams
            │
            ├── Analytics Plugin
            │   ├── Usage tracking
            │   └── Popular songs
            │
            └── Billing Plugin
                ├── Payment processing
                └── Auto-renewal
```

---

**Current Status**: ✅ Main Controller Complete | 🚧 Sub-Controller In Progress
