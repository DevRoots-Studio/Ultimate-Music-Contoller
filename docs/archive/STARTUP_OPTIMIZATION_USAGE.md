# Startup Optimization - Usage Guide

This guide explains how to use the new startup optimization features to control memory usage during bot initialization.

---

## 🚀 Quick Start

### Default Behavior (Parallel Mode)

```bash
npm start
# or
npm run dev
```

**Effect:** All bots start at once (fastest startup, highest memory spike)

---

## 📋 Startup Modes

### 1. Parallel Mode (Default)

**Best for:** Servers with 2+ GB RAM

```bash
npm start
```

**Behavior:**

- All bots start simultaneously
- Fastest startup time (~5-8 seconds)
- Highest memory spike (250-590 MB)
- Returns to 150-200 MB steady-state

---

### 2. Sequential Mode

**Best for:** Servers with < 1 GB RAM (VPS, limited environments)

**Windows (PowerShell):**

```powershell
$env:STARTUP_MODE="sequential"; npm start
```

**Linux/Mac:**

```bash
STARTUP_MODE=sequential npm start
```

**Behavior:**

- Bots start one at a time
- Slowest startup (~15-20 seconds for 5 bots)
- Lowest memory spike (200-300 MB)
- Each bot waits for previous to be ready

**Customization:**

```bash
# Change delay between bots (default: 2000ms)
STARTUP_MODE=sequential STARTUP_SEQUENTIAL_DELAY=3000 npm start

# Disable waiting for ready event (faster but less safe)
STARTUP_MODE=sequential STARTUP_WAIT_FOR_READY=false npm start
```

---

### 3. Batched Mode

**Best for:** Servers with 1-2 GB RAM (balanced approach)

**Windows (PowerShell):**

```powershell
$env:STARTUP_MODE="batched"; npm start
```

**Linux/Mac:**

```bash
STARTUP_MODE=batched npm start
```

**Behavior:**

- Bots start in groups of 2 (default)
- Moderate startup time (~10-12 seconds)
- Moderate memory spike (220-380 MB)
- Good balance of speed and memory

**Customization:**

```bash
# Start 3 bots at a time
STARTUP_MODE=batched STARTUP_BATCH_SIZE=3 npm start

# Change delay between batches (default: 3000ms)
STARTUP_MODE=batched STARTUP_BATCH_DELAY=5000 npm start
```

---

## 🔧 All Environment Variables

| Variable                   | Default    | Description                                          |
| -------------------------- | ---------- | ---------------------------------------------------- |
| `STARTUP_MODE`             | `parallel` | Startup mode: `parallel`, `sequential`, or `batched` |
| `STARTUP_SEQUENTIAL_DELAY` | `2000`     | Delay between bots in sequential mode (milliseconds) |
| `STARTUP_BATCH_SIZE`       | `2`        | Number of bots per batch in batched mode             |
| `STARTUP_BATCH_DELAY`      | `3000`     | Delay between batches in batched mode (milliseconds) |
| `STARTUP_WAIT_FOR_READY`   | `true`     | Wait for bot ready event before continuing           |
| `STARTUP_READY_TIMEOUT`    | `30000`    | Max wait time for bot ready event (milliseconds)     |
| `STARTUP_LOG_MEMORY`       | `false`    | Enable detailed memory logging during startup        |

---

## 📊 Memory Logging

### Enable Memory Tracking

**Windows (PowerShell):**

```powershell
$env:STARTUP_LOG_MEMORY="true"; npm start
```

**Linux/Mac:**

```bash
STARTUP_LOG_MEMORY=true npm start
```

**Output Example:**

```text
[SubController] 📊 [MEMORY] Before bot startup - RSS: 145MB | Heap Used: 89MB | Heap Total: 120MB | External: 15MB
[SubController] 📊 [MEMORY] After bot 1/5 - RSS: 245MB | Heap Used: 156MB | Heap Total: 185MB | External: 28MB
[SubController] 📊 [MEMORY] After bot 2/5 - RSS: 298MB | Heap Used: 189MB | Heap Total: 210MB | External: 35MB
...
[SubController] 📊 [MEMORY] After bot startup - RSS: 187MB | Heap Used: 112MB | Heap Total: 145MB | External: 22MB
```

---

## 🎯 Recommended Configurations by Environment

### Development (Local Machine with Plenty of RAM)

```bash
# Fast startup, don't worry about memory
npm run dev
```

### Production - Large Server (4+ GB RAM)

```bash
# Default parallel mode
npm start
```

### Production - Medium Server (2-4 GB RAM)

```bash
# Batched mode for safety margin
STARTUP_MODE=batched npm start
```

### Production - Small VPS (1-2 GB RAM)

```bash
# Batched mode with smaller batch size
STARTUP_MODE=batched STARTUP_BATCH_SIZE=1 STARTUP_BATCH_DELAY=2000 npm start
```

### Production - Minimal VPS (512 MB - 1 GB RAM)

```bash
# Sequential mode, slower but safest
STARTUP_MODE=sequential STARTUP_SEQUENTIAL_DELAY=3000 npm start
```

### Docker Container with Memory Limit

```bash
# Sequential mode + memory logging to monitor
STARTUP_MODE=sequential STARTUP_LOG_MEMORY=true npm start
```

---

## 🐳 Docker Example

### Dockerfile

```dockerfile
FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./
RUN npm ci --only=production

# Copy application
COPY . .

# Set environment variables for startup optimization
ENV STARTUP_MODE=sequential
ENV STARTUP_SEQUENTIAL_DELAY=2500
ENV STARTUP_LOG_MEMORY=true

# Expose port if needed
EXPOSE 3000

# Start with increased heap size (already in package.json)
CMD ["npm", "start"]
```

### docker-compose.yml

```yaml
version: "3.8"

services:
  music-controller:
    build: .
    environment:
      - STARTUP_MODE=batched
      - STARTUP_BATCH_SIZE=2
      - STARTUP_BATCH_DELAY=3000
      - STARTUP_LOG_MEMORY=true
    mem_limit: 1g
    mem_reservation: 512m
    restart: unless-stopped
```

---

## 🔍 Troubleshooting

### Issue: Bots timeout during startup

**Solution:** Increase ready timeout

```bash
STARTUP_READY_TIMEOUT=60000 npm start  # 60 seconds
```

### Issue: Still getting high memory spikes

**Solution:** Use sequential mode with longer delays

```bash
STARTUP_MODE=sequential STARTUP_SEQUENTIAL_DELAY=5000 npm start
```

### Issue: Startup takes too long

**Solution:** Use batched mode or increase batch size

```bash
STARTUP_MODE=batched STARTUP_BATCH_SIZE=3 STARTUP_BATCH_DELAY=2000 npm start
```

### Issue: Want to see memory usage

**Solution:** Enable memory logging

```bash
STARTUP_LOG_MEMORY=true npm start
```

### Issue: Bot crashes with "JavaScript heap out of memory"

**Solutions:**

1. Heap size is already increased to 1024 MB in package.json
2. Use sequential mode to reduce spike
3. If still failing, manually increase heap further:

```bash
# Increase to 2048 MB (2 GB)
node --max-old-space-size=2048 .
```

---

## 📈 Performance Comparison

| Mode            | 5 Bots Startup Time | Peak Memory | Steady Memory | Best For   |
| --------------- | ------------------- | ----------- | ------------- | ---------- |
| **Parallel**    | ~5-8 seconds        | 250-590 MB  | 150-200 MB    | 2+ GB RAM  |
| **Batched (2)** | ~10-12 seconds      | 220-380 MB  | 150-200 MB    | 1-2 GB RAM |
| **Sequential**  | ~15-20 seconds      | 200-300 MB  | 150-200 MB    | < 1 GB RAM |

---

## 🧪 Testing Your Configuration

### Test Memory Usage

```bash
# Run with memory logging to see actual usage
STARTUP_LOG_MEMORY=true npm start
```

### Test Different Modes

```bash
# Try each mode and observe startup time + stability
STARTUP_MODE=parallel npm start
STARTUP_MODE=batched npm start
STARTUP_MODE=sequential npm start
```

### Benchmark Script

Create a file `benchmark-startup.sh` (Linux/Mac) or `benchmark-startup.ps1` (Windows):

**Linux/Mac:**

```bash
#!/bin/bash

echo "=== Testing Parallel Mode ==="
time STARTUP_MODE=parallel STARTUP_LOG_MEMORY=true npm start &
sleep 30
pkill -f "node.*index.js"
sleep 5

echo "=== Testing Batched Mode ==="
time STARTUP_MODE=batched STARTUP_LOG_MEMORY=true npm start &
sleep 30
pkill -f "node.*index.js"
sleep 5

echo "=== Testing Sequential Mode ==="
time STARTUP_MODE=sequential STARTUP_LOG_MEMORY=true npm start &
sleep 30
pkill -f "node.*index.js"
```

**Windows PowerShell:**

```powershell
Write-Host "=== Testing Parallel Mode ==="
$env:STARTUP_MODE="parallel"
$env:STARTUP_LOG_MEMORY="true"
Measure-Command { npm start }

Write-Host "=== Testing Batched Mode ==="
$env:STARTUP_MODE="batched"
$env:STARTUP_LOG_MEMORY="true"
Measure-Command { npm start }

Write-Host "=== Testing Sequential Mode ==="
$env:STARTUP_MODE="sequential"
$env:STARTUP_LOG_MEMORY="true"
Measure-Command { npm start }
```

---

## 💡 Best Practices

1. **Use Parallel Mode by Default**
   - If you have adequate RAM (2+ GB), stick with parallel
   - It's the fastest and simplest

2. **Only Optimize If Needed**
   - If you're experiencing crashes or high memory issues
   - Switch to batched or sequential mode

3. **Enable Memory Logging in Production**
   - At least during initial deployment
   - Helps identify if you need to switch modes
   - Can disable once stable

4. **Monitor Your System**
   - Use `htop`, `top`, or Task Manager to watch RAM usage
   - Check logs for "heap out of memory" errors
   - Adjust mode accordingly

5. **Test Before Production**
   - Try different modes in your staging environment
   - Measure actual memory usage and startup time
   - Choose the best configuration for your setup

---

## 📝 Configuration File (Alternative to Environment Variables)

If you prefer not to use environment variables, you can edit `src/config/config.js`:

```javascript
static STARTUP = {
  MODE: "batched",              // Change this to: parallel, sequential, or batched
  SEQUENTIAL_DELAY: 2000,       // Adjust delays as needed
  BATCH_SIZE: 2,
  BATCH_DELAY: 3000,
  WAIT_FOR_READY: true,
  READY_TIMEOUT: 30000,
  LOG_MEMORY: true,             // Enable for monitoring
};
```

**Note:** Environment variables will override these defaults if set.

---

## 🎓 Understanding the Output

### Parallel Mode

```text
[SubController] ℹ  Restoring active bots using parallel mode...
[SubController] 🐛 Starting all bots in parallel...
[SubController] ✅ Restored 5 active bots
```

### Sequential Mode

```text
[SubController] ℹ  Restoring active bots using sequential mode...
[SubController] 🐛 Starting bots sequentially with 2000ms delay...
[SubController] ℹ  Starting bot 1/5: 1456372990512992256
[SubController] 🐛 Waiting 2000ms before starting next bot...
[SubController] ℹ  Starting bot 2/5: 1458165730355712050
...
[SubController] ✅ Restored 5 active bots
```

### Batched Mode

```text
[SubController] ℹ  Restoring active bots using batched mode...
[SubController] 🐛 Starting bots in batches of 2 with 3000ms delay...
[SubController] ℹ  Starting batch 1/3 (2 bots)
[SubController] 🐛 Waiting 3000ms before starting next batch...
[SubController] ℹ  Starting batch 2/3 (2 bots)
...
[SubController] ✅ Restored 5 active bots
```

---

**Last Updated:** 2026-02-01  
**Version:** 2.0.0  
**Status:** Production Ready
