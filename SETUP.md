# Quick Setup Guide

## 📋 Prerequisites

- Node.js v18+ installed
- Discord Bot created (https://discord.com/developers/applications)
- Bot token ready

---

## 🚀 Setup Steps

### 1. Configure Bot Token

Edit `database/data/config.json`:

```json
{
  "token": "YOUR_BOT_TOKEN_HERE",
  "owners": ["YOUR_DISCORD_USER_ID"],
  "color": "#2b2d31"
}
```

**How to get your Discord User ID:**

1. Enable Developer Mode in Discord Settings → Advanced
2. Right-click your username → Copy User ID

---

### 2. Install Dependencies

```bash
npm install
```

This will install:

- discord.js (Discord API)
- st.db (Database)
- chalk (Colored logging)
- moment (Date handling)
- And all other dependencies

---

### 3. Verify Database Files

Ensure these files exist in `database/data/`:

- ✅ config.json
- ✅ subscriptions.json
- ✅ subcontrollers.json
- ✅ codes.json
- ✅ tokens.json
- ✅ logs.json

(They should have been created automatically)

---

### 4. Start the Main Controller

**Development Mode** (auto-restart on file changes):

```bash
npm run dev
```

**Production Mode**:

```bash
npm start
```

---

## ✅ Verify It's Working

You should see:

```
╔═══════════════════════════════════════════════════════════════╗
║                     MUSIC CONTROLLER                          ║
║                  Main Controller v1.0.0                       ║
╚═══════════════════════════════════════════════════════════════╝

[INFO] [DatabaseService] Database service initialized successfully
[INFO] [SubscriptionManager] Initializing Subscription Manager...
[SUCCESS] [SubscriptionManager] Subscription Manager initialized
[INFO] [SubControllerManager] Initializing SubController Manager...
[SUCCESS] [SubControllerManager] SubController Manager initialized
🤖 [MainController] Logged in as YourBotName#1234
✅ [MainController] Main Controller is ready!
```

---

## 🔧 Troubleshooting

### "Invalid token" Error

- Double-check your bot token in `config.json`
- Make sure token is wrapped in quotes
- Ensure no extra spaces

### Database Errors

- Verify all JSON files are valid (no trailing commas)
- Check file permissions
- Delete and recreate database files if corrupted

### Bot Not Responding

- Check bot has necessary intents enabled in Discord Developer Portal:
  - Guilds
  - Guild Messages
  - Message Content (Privileged Intent - must be enabled!)

---

## 🎯 Next Steps

1. ✅ Main Controller is running
2. 🚧 Next: Implement Sub-Controllers (per server)
3. 🚧 Then: Add commands and music features

---

## 📚 Need Help?

- Check `README.md` for full documentation
- See `OLD_VERSION_FEATURES.md` for feature reference
- Review code comments in source files

---

**Happy Coding! 🎵**
