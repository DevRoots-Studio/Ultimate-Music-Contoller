# Startup Optimization - Quick Reference

## 🚀 One-Command Solutions

### I have plenty of RAM (2+ GB)

```bash
npm start
```

✅ Default mode, fastest startup

### I have limited RAM (512 MB - 1 GB)

**Windows:**

```powershell
$env:STARTUP_MODE="sequential"; npm start
```

**Linux/Mac:**

```bash
STARTUP_MODE=sequential npm start
```

✅ Slowest, but uses least memory

### I want a balanced approach (1-2 GB RAM)

**Windows:**

```powershell
$env:STARTUP_MODE="batched"; npm start
```

**Linux/Mac:**

```bash
STARTUP_MODE=batched npm start
```

✅ Good balance of speed and memory

### I want to monitor memory usage

**Windows:**

```powershell
$env:STARTUP_LOG_MEMORY="true"; npm start
```

**Linux/Mac:**

```bash
STARTUP_LOG_MEMORY=true npm start
```

✅ Shows detailed memory stats

---

## 📊 Mode Comparison

| Mode       | Startup Time | Memory Spike | Best For   |
| ---------- | ------------ | ------------ | ---------- |
| Parallel   | ~5-8s        | 250-590 MB   | 2+ GB RAM  |
| Batched    | ~10-12s      | 220-380 MB   | 1-2 GB RAM |
| Sequential | ~15-20s      | 200-300 MB   | < 1 GB RAM |

All modes: **150-200 MB steady-state** ✅

---

## 🔧 Quick Customization

### Change Sequential Delay

```bash
STARTUP_MODE=sequential STARTUP_SEQUENTIAL_DELAY=3000 npm start
```

### Change Batch Size

```bash
STARTUP_MODE=batched STARTUP_BATCH_SIZE=3 npm start
```

### Combine Multiple Options

```bash
STARTUP_MODE=batched STARTUP_BATCH_SIZE=2 STARTUP_LOG_MEMORY=true npm start
```

---

## 🆘 Common Issues

**Bots timeout during startup:**

```bash
STARTUP_READY_TIMEOUT=60000 npm start
```

**Out of memory error:**

- Already using 1024 MB heap (configured)
- Try sequential mode if still failing

**Startup too slow:**

- Use batched with larger batch size
- Or switch back to parallel if you have RAM

---

## 📝 Environment Variables Cheat Sheet

```bash
STARTUP_MODE=parallel|sequential|batched  # Startup mode
STARTUP_SEQUENTIAL_DELAY=2000             # Sequential delay (ms)
STARTUP_BATCH_SIZE=2                      # Bots per batch
STARTUP_BATCH_DELAY=3000                  # Batch delay (ms)
STARTUP_WAIT_FOR_READY=true|false         # Wait for ready event
STARTUP_READY_TIMEOUT=30000               # Ready timeout (ms)
STARTUP_LOG_MEMORY=true|false             # Memory logging
```

---

**Need more details?** See `STARTUP_OPTIMIZATION_USAGE.md`
