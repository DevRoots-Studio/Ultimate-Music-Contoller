# RAM Optimization: Resource Sharing Between Bots

## 📋 Overview

This document explores strategies for reducing RAM consumption by sharing resources between multiple music bot instances. Currently, each bot runs as a completely independent Discord client, which means significant memory duplication.

**Current RAM Usage:** ~760-1080 MB for 5 bots  
**Potential Savings:** ~200-400 MB (20-40% reduction)

---

## 🎯 Goal

Reduce memory footprint by:

1. Sharing common data structures between bot instances
2. Consolidating redundant Discord API caches
3. Implementing efficient resource pooling
4. Optimizing voice connection management

---

## ❌ Why Traditional Sharding Won't Work

### What is Discord.js Sharding?

Discord.js sharding is designed for **single large bots** that need to scale across multiple servers. It:

- Splits one bot's guilds across multiple processes
- Each shard handles a subset of guilds
- Used when a bot is in 2,500+ servers

### Why It Doesn't Apply Here

Our system has **multiple separate bots**, not one bot across many servers:

- Bot A (ID: 1456372990512992256) → Server A
- Bot B (ID: 1458165730355712050) → Server B
- Bot C (ID: 1419713643687182477) → Server C
- etc.

Each bot has a **different token** and **different identity**. Sharding can't combine them because Discord treats them as completely separate applications.

---

## ✅ What We CAN Do: Resource Sharing Strategies

### Strategy 1: Shared Cache Layer

**Problem:** Each Discord.js client maintains its own cache for:

- Guild data
- Channel data
- User data
- Role data
- Message cache

**Solution:** Implement a shared cache manager that all bots can read from.

#### Implementation Plan

```javascript
// src/shared/cache/SharedCacheManager.js
class SharedCacheManager {
  constructor() {
    this.guilds = new Map(); // guildId -> guild data
    this.channels = new Map(); // channelId -> channel data
    this.users = new Map(); // userId -> user data
    this.voiceStates = new Map(); // guildId -> Map<userId, voiceState>
  }

  // Bots register their cache updates here
  updateGuild(guildId, data) {
    this.guilds.set(guildId, data);
  }

  // Bots can read from shared cache instead of making API calls
  getGuild(guildId) {
    return this.guilds.get(guildId);
  }

  // Voice state tracking (important for music bots)
  updateVoiceState(guildId, userId, state) {
    if (!this.voiceStates.has(guildId)) {
      this.voiceStates.set(guildId, new Map());
    }
    this.voiceStates.get(guildId).set(userId, state);
  }
}
```

#### Integration with Bots

```javascript
// src/MusicBot/MusicBot.js
export class MusicBot {
  constructor(config, sharedCache) {
    this.config = config;
    this.sharedCache = sharedCache; // Injected dependency

    // Reduce Discord.js internal caches
    this.client = new Client({
      intents: [...],
      makeCache: Options.cacheWithLimits({
        MessageManager: 0,        // Don't cache messages
        GuildMemberManager: 0,    // Don't cache members
        PresenceManager: 0,       // Don't cache presences
        // Keep only essential caches small
        GuildManager: 10,
        ChannelManager: 50,
      }),
    });
  }
}
```

**RAM Savings:** ~30-50 MB per bot (150-250 MB total for 5 bots)

---

### Strategy 2: Singleton Voice Connection Pool

**Problem:** Each bot initializes its own voice processing pipeline:

- @discordjs/voice adapters
- @discordjs/opus encoders
- Audio player instances
- Network socket pools

**Solution:** Create a shared voice connection manager.

#### Implementation Plan

```javascript
// src/shared/voice/VoiceConnectionPool.js
class VoiceConnectionPool {
  constructor() {
    this.connections = new Map(); // channelId -> VoiceConnection
    this.players = new Map(); // channelId -> AudioPlayer
  }

  async getOrCreateConnection(channel, bot) {
    const existing = this.connections.get(channel.id);
    if (existing && existing.state.status !== VoiceConnectionStatus.Destroyed) {
      return existing;
    }

    const connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
    });

    this.connections.set(channel.id, connection);
    return connection;
  }

  cleanup(channelId) {
    const conn = this.connections.get(channelId);
    if (conn) {
      conn.destroy();
      this.connections.delete(channelId);
    }
  }
}
```

**RAM Savings:** ~20-30 MB per bot (100-150 MB total for 5 bots)

---

### Strategy 3: Shared DisTube Plugin Instances

**Problem:** Each bot creates its own instances of:

- YouTubePlugin
- SpotifyPlugin (if enabled)
- SoundCloudPlugin (if enabled)

**Solution:** Plugins are stateless - share one instance across all bots.

#### Implementation Plan

```javascript
// src/SubController/managers/BotManager.js
export class BotManager {
  constructor(subController) {
    this.subController = subController;

    // Create shared plugin instances ONCE
    this.sharedPlugins = {
      youtube: new YouTubePlugin({}),
      // spotify: new SpotifyPlugin(),
      // soundcloud: new SoundCloudPlugin(),
    };
  }

  async startBot(botId, subscription) {
    const musicBot = new MusicBot({
      botId,
      token,
      serverId,
      ownerId,
      profile,
      subscription,
      manager: this,
      sharedPlugins: this.sharedPlugins, // Pass shared plugins
    });

    await musicBot.initialize();
    // ...
  }
}
```

```javascript
// src/MusicBot/MusicBot.js
export class MusicBot {
  constructor(config) {
    this.config = config;

    this.distube = new DisTube(this.client, {
      emitNewSongOnly: true,
      savePreviousSongs: true,
      plugins: config.sharedPlugins
        ? Object.values(config.sharedPlugins) // Reuse shared instances
        : [new YouTubePlugin(this.config)], // Fallback
    });
  }
}
```

**RAM Savings:** ~15-25 MB per bot (75-125 MB total for 5 bots)

---

### Strategy 4: Event Handler Deduplication

**Problem:** Each bot loads 7 event files and 12 command files from disk multiple times.

**Solution:** Load files once, reuse the handlers.

#### Implementation Plan

```javascript
// src/MusicBot/handlers/SharedHandlerLoader.js
class SharedHandlerLoader {
  constructor() {
    this.loadedEvents = new Map(); // eventName -> handler function
    this.loadedCommands = new Map(); // commandName -> handler function
  }

  async loadEventsOnce(eventsPath) {
    if (this.loadedEvents.size > 0) return this.loadedEvents;

    const eventFiles = fs
      .readdirSync(eventsPath)
      .filter((f) => f.endsWith(".js"));
    for (const file of eventFiles) {
      const { default: event } = await import(`file://${eventsPath}/${file}`);
      if (event?.name) {
        this.loadedEvents.set(event.name, event);
      }
    }
    return this.loadedEvents;
  }

  attachEventsToBot(bot) {
    for (const [name, event] of this.loadedEvents) {
      if (event.type === "distube") {
        bot.distube.on(name, (...args) => event.execute(...args, bot));
      } else {
        bot.client.on(name, (...args) => event.execute(...args, bot));
      }
    }
  }
}
```

**RAM Savings:** ~5-10 MB per bot (25-50 MB total for 5 bots)

---

## 📊 Combined Impact Analysis

| Strategy                | RAM Saved Per Bot | Total Saved (5 bots) | Implementation Complexity |
| ----------------------- | ----------------- | -------------------- | ------------------------- |
| Shared Cache Layer      | 30-50 MB          | 150-250 MB           | Medium                    |
| Voice Connection Pool   | 20-30 MB          | 100-150 MB           | Medium-High               |
| Shared Plugin Instances | 15-25 MB          | 75-125 MB            | Low                       |
| Handler Deduplication   | 5-10 MB           | 25-50 MB             | Low                       |
| **TOTAL**               | **70-115 MB**     | **350-575 MB**       | **Varies**                |

### Expected Final RAM Usage

| Scenario                       | Before          | After Optimizations | Savings                 |
| ------------------------------ | --------------- | ------------------- | ----------------------- |
| Current (All intents)          | 760-1080 MB     | N/A                 | N/A                     |
| After Fix #1 (Reduced intents) | 660-880 MB      | N/A                 | 100-200 MB              |
| After Resource Sharing         | 660-880 MB      | 310-505 MB          | 350-575 MB              |
| **COMBINED**                   | **760-1080 MB** | **310-505 MB**      | **455-775 MB (50-70%)** |

---

## 🚀 Implementation Roadmap

### Phase 1: Low-Hanging Fruit (1-2 days)

**Goal:** 100-175 MB saved with minimal risk

1. ✅ **Reduce Gateway Intents** (COMPLETED)
   - Already implemented
   - 100-200 MB saved

2. **Shared Plugin Instances**
   - Modify `BotManager.js` to create plugins once
   - Pass to each `MusicBot` instance
   - **Effort:** 2-3 hours
   - **Risk:** Low
   - **Savings:** 75-125 MB

3. **Handler Deduplication**
   - Create `SharedHandlerLoader` class
   - Load event/command files once globally
   - Attach to each bot instance
   - **Effort:** 3-4 hours
   - **Risk:** Low
   - **Savings:** 25-50 MB

### Phase 2: Medium Complexity (3-5 days)

**Goal:** Additional 150-250 MB saved

4. **Shared Cache Layer**
   - Create `SharedCacheManager` service
   - Inject into each bot
   - Configure Discord.js cache limits
   - Test extensively (cache invalidation is tricky!)
   - **Effort:** 1-2 days
   - **Risk:** Medium (cache synchronization bugs)
   - **Savings:** 150-250 MB

### Phase 3: Advanced Optimization (1 week)

**Goal:** Additional 100-150 MB saved

5. **Voice Connection Pool**
   - Create `VoiceConnectionPool` manager
   - Refactor DisTube integration
   - Handle edge cases (bot restarts, connection failures)
   - **Effort:** 3-5 days
   - **Risk:** High (voice is complex)
   - **Savings:** 100-150 MB

---

## ⚠️ Risks & Considerations

### 1. Cache Synchronization Issues

**Problem:** Multiple bots reading/writing to shared cache could cause race conditions.

**Mitigation:**

- Use immutable data structures
- Implement copy-on-write semantics
- Add cache version tracking

### 2. Voice Connection Conflicts

**Problem:** Two bots trying to join the same channel simultaneously.

**Mitigation:**

- Lock mechanism in `VoiceConnectionPool`
- Bot allocation logic (already partially implemented in `MusicBot.js` lines 334-388)

### 3. Memory Leaks

**Problem:** Shared resources not properly cleaned up when bots stop.

**Mitigation:**

- Reference counting for shared resources
- Explicit cleanup in bot shutdown handlers
- Memory monitoring/alerting

### 4. Debugging Complexity

**Problem:** Harder to trace bugs when resources are shared.

**Mitigation:**

- Extensive logging with bot IDs
- Resource ownership tracking
- Integration tests for multi-bot scenarios

---

## 🧪 Testing Strategy

### 1. Unit Tests

- Test shared cache reads/writes
- Test plugin instance reuse
- Test handler attachment/detachment

### 2. Integration Tests

- Start 5 bots simultaneously
- Verify no resource conflicts
- Measure actual RAM usage

### 3. Load Tests

- Simulate concurrent music playing
- Test voice connection pooling
- Monitor for memory leaks over time

### 4. Rollback Plan

- Keep old implementation in git branch
- Feature flag for resource sharing
- Ability to disable per optimization

---

## 📝 Recommended Next Steps

1. **Measure Baseline**
   - Add RAM monitoring to startup sequence
   - Log memory usage per bot
   - Establish metrics

2. **Implement Phase 1**
   - Start with shared plugins (easiest, good ROI)
   - Then add handler deduplication
   - **Total time:** 1-2 days
   - **Expected savings:** 100-175 MB

3. **Evaluate Results**
   - Run for 24-48 hours in production
   - Monitor for issues
   - Measure actual savings

4. **Decide on Phase 2**
   - If Phase 1 is successful and more savings needed
   - Consider shared cache (higher risk, higher reward)

---

## 🎓 Learning Resources

- [Discord.js Caching Guide](https://discordjs.guide/popular-topics/caching.html)
- [Discord.js Voice Connections](https://discordjs.guide/voice/)
- [Node.js Memory Management](https://nodejs.org/en/docs/guides/simple-profiling/)
- [V8 Heap Snapshots](https://nodejs.org/en/docs/guides/debugging-getting-started/)

---

## 💡 Alternative Approaches

### Approach A: Multi-Process Architecture

- Run each bot in a separate Node.js process
- Communicate via IPC (Inter-Process Communication)
- **Pros:** Complete isolation, easier debugging
- **Cons:** Higher total RAM (no resource sharing), more complex deployment

### Approach B: Worker Threads

- Use Node.js worker threads for bot instances
- Share memory via SharedArrayBuffer
- **Pros:** True parallelism, memory sharing
- **Cons:** Complex to implement, limited Discord.js support

### Approach C: Microservices

- Split into multiple services (Web Dashboard, Bot Manager, Voice Handler)
- Use Redis for shared state
- **Pros:** Highly scalable, cloud-native
- **Cons:** Overkill for current scale, operational complexity

---

## 📞 Questions & Discussion

**Q: Why not just increase server RAM?**  
A: While feasible, optimization is good engineering practice. Lower RAM = lower costs, more headroom for growth.

**Q: Will this affect bot performance?**  
A: Minimal impact expected. Shared resources may actually improve performance due to better cache hit rates.

**Q: What if a shared resource crashes?**  
A: Need circuit breaker pattern and fallback to bot-local resources.

**Q: How do we monitor RAM in production?**  
A: Use `process.memoryUsage()` in Node.js, export metrics to monitoring system (Grafana, Datadog, etc.)

---

**Last Updated:** 2026-02-01  
**Authors:** Antigravity AI Assistant  
**Status:** Proposed - Awaiting Implementation Decision
