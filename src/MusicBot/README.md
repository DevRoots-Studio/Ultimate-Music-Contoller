# Modular Music Bot Structure

## 📁 Directory Organization

```
src/MusicBot/
├── MusicBot.js                    # Main bot class
├── commands/                      # Music commands
│   ├── index.js                  # Command loader
│   ├── play.js                   # Play command
│   ├── pause.js                  # Pause command
│   ├── resume.js                 # Resume command
│   ├── skip.js                   # Skip command
│   ├── stop.js                   # Stop command
│   ├── queue.js                  # Queue command
│   ├── volume.js                 # Volume command
│   ├── loop.js                   # Loop command
│   ├── shuffle.js                # Shuffle command
│   └── nowplaying.js             # Now playing command
│
├── buttons/                       # Button interactions
│   ├── index.js                  # Button loader
│   ├── pauseToggle.js            # Pause/Resume button
│   ├── skip.js                   # Skip button
│   ├── stop.js                   # Stop button
│   ├── repeat.js                 # Repeat button
│   ├── shuffle.js                # Shuffle button
│   ├── volumeUp.js               # Volume up button
│   ├── volumeDown.js             # Volume down button
│   ├── queueInfo.js              # Queue info button
│   ├── rewind10.js               # Rewind 10s button
│   └── forward10.js              # Forward 10s button
│
├── events/                        # DisTube events
│   ├── index.js                  # Event loader
│   ├── playSong.js               # Play song event
│   ├── addSong.js                # Add song event
│   ├── addList.js                # Add list event
│   ├── finish.js                 # Finish event
│   ├── error.js                  # Error event
│   └── disconnect.js             # Disconnect event
│
└── utils/                         # Bot utilities
    ├── embedBuilder.js           # Embed templates
    ├── buttonBuilder.js          # Button templates
    └── formatters.js             # Format helpers
```

## 🎯 Command Structure

Each command file follows this structure:

```javascript
export default {
  name: "play",
  aliases: ["p", "شغل"],
  description: "Play a song or playlist",

  async execute(message, args, distube) {
    // Command logic here
  },
};
```

## 🔘 Button Structure

Each button file follows this structure:

```javascript
export default {
  customId: "pauseToggle",

  async execute(interaction, queue, distube) {
    // Button logic here
  },
};
```

## 📡 Event Structure

Each event file follows this structure:

```javascript
export default {
  name: "playSong",

  async execute(queue, song) {
    // Event logic here
  },
};
```

## ✨ Benefits

1. **Modularity**: Each feature in its own file
2. **Maintainability**: Easy to find and update specific features
3. **Scalability**: Easy to add new commands/buttons/events
4. **Debugging**: Isolated code for easier troubleshooting
5. **Team Collaboration**: Multiple developers can work on different files

## 🔧 Loading System

All modules are dynamically loaded at runtime through index.js files, making it easy to add/remove features without touching the main bot code.
