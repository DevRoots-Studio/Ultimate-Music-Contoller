# Contributing: How to add features, commands, and buttons

This document explains, at a glance, how the project is organized and the concrete steps (and example templates) you should follow to add a new feature, a music command, a button, or an event handler for the MusicBot.

---

## 🚀 Project layout (relevant parts)

- `src/MusicBot/`

  - `MusicBot.js` — main bot class. Loads commands/events and handles interactions.
  - `Commands/` — message command files (one file = one command). Examples: `play.js`, `nowplaying.js`.
  - `buttons/` — button interaction handlers. The `interactionCreate` handler loads `buttons/<name>.js` where `<name>` is the first segment of `customId` (split by `_`). Example: `player.js`.
  - `Events/` — Distube and playback-related event handlers (e.g., `playSong.js`, `addSong.js`, `resume.js`). Files can declare `type: 'distube'` to be attached to Distube.
  - `README.md` — helpful notes about MusicBot.

- `src/shared/` — shared utilities, logger, helpers (put helpers and reusable code here).

---

## ✅ How to add a new message command (short steps)

1. Create a file in `src/MusicBot/Commands/` e.g. `mycommand.js`.
2. Export a default command object that includes at least `name` and an `execute` function.
   - The `execute` signature is `(message, args, bot)` or similar.
3. Use `message.reply()` or `message.channel.send()` for replies.
4. Optionally add `aliases`, `description`, and `permissions` keys.
5. No manual registration is required: `MusicBot._loadHandlers()` auto-loads all files in `Commands/`.

Example command template:

```js
export default {
  name: "mycommand",
  aliases: ["mc"],
  description: "Do something helpful",
  execute: async (message, args, bot) => {
    // access bot.distube, bot.client, etc.
    message.reply("Hello from mycommand");
  },
};
```

Testing: run the bot locally, call the command, ensure replies and errors are handled gracefully.

---

## 🔘 How to add a new button (interaction)

Buttons are handled centrally via `client.on('interactionCreate')` in `MusicBot.js`.

There are two patterns:

- Small feature or shared set: create a new file in `src/MusicBot/buttons/<name>.js` and make button `customId` values start with `<name>_...`.
- Central player: the `player.js` file handles `player_*` requests (recommended when multiple related actions are grouped).

Steps:

1. Create `src/MusicBot/buttons/<name>.js` (or extend `player.js` if it's player-related).
2. Export a default object with `name` & `execute(interaction, bot)`.
3. The first segment of `interaction.customId.split('_')[0]` determines which file will be loaded.
4. Always call `await interaction.deferUpdate()` or `interaction.reply()` quickly to avoid timeouts.
5. Use the queue object (`bot.distube.getQueue(interaction.guildId)`) to access playback state.

Example button handler template (`src/MusicBot/buttons/mystuff.js`):

```js
export default {
  name: "mystuff",
  execute: async (interaction, bot) => {
    await interaction.deferUpdate();
    // handle action based on interaction.customId (e.g. mystuff_do)
    interaction.followUp({ content: "Done", ephemeral: true });
  },
};
```

Important: Buttons for non-premium bots must have an emoji and/or label. In this codebase, buttons are expected to have an emoji (no visible label preferred for the UI).

---

## 🎶 How to add a Distube playback event

1. Create a file in `src/MusicBot/Events/` with e.g. `name: 'playSong'` and `type: 'distube'`.
2. Export default object `{ name, type: 'distube', execute: (queue, song, ...args) => { ... } }`.
3. It will be attached to Distube automatically during bot initialization.

Example:

```js
export default {
  name: "playSong",
  type: "distube",
  execute: (queue, song, musicBotInstance) => {
    // call shared helper to send playing panel
    // e.g. updatePlayingMessage(queue);
  },
};
```

---

## 🧩 Shared helpers and assets

- Put reusable logic in `src/shared/` (e.g., `utils/`, `database/`).
- Images used by the player embed (panel) live in `src/assets/` or in the old version assets if needed.

To add a helper:

1. Create `src/shared/utils/myHelper.js` and export functions.
2. Import from modules that need them.

---

## 🔬 Testing & QA checklist

- Lint and run any test scripts.
- Run the bot locally (create a test bot in a test server):
  - `node index.js` or `npm run start` (see package.json).
  - Play a track with `!play` and confirm:
    - A _single_ playing message is sent on first play.
    - Buttons appear (emojis present). No validation errors.
    - Interactions on buttons work and update the same message.
    - ‘Searching…’ status messages are deleted after playback starts.
- Try paused/resume, volume, seek, loop, autoplay — confirm `updatePlayingMessage` edits the same message (message id stored on `queue.playMessageId`).

---

## ✅ Best practices & tips (commercial-ready)

- Keep single responsibility: one command per file, grouped button handlers for related functionality.
- Use shared utilities for repeated logic (formatting, time formatting, image attachment handling).
- Add robust error handling; return informative user-facing feedback (short ephemeral messages on interactions).
- Test UI changes on a test server to avoid spamming production channels.
- Follow a consistent naming convention: `player_*` for player buttons, `commands` named after their command, `events` named for Distube events.

---

## PR checklist (before merge)

- [ ] New code is covered by tests or manual QA steps listed above
- [ ] Code is linted and formatted
- [ ] New commands/buttons registered or autoloaded by file placement
- [ ] Confirmed no missing emoji/label issues for buttons
- [ ] Updated docs if behavior or public APIs changed

---

If you want, I can also create a small checklist script or a local test harness that automatically simulates play + button clicks for smoke testing.

---

File created at project root: `CONTRIBUTING_FEATURES.md` — tell me if you'd like this expanded with concrete templates for more advanced features (e.g., background services, persistent storage migration steps).
