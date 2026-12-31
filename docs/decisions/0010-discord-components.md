# 0010: Messages use Components V2 and the newest parts, with a way back

Status: accepted
Date: 2027-01-01

## Why

Part of the messages were embeds, part were containers, and there were many buttons. Discord now has containers, sections, galleries, dialogs with menus and file uploads, and since December 2026 overflow menus and collapsible parts.

## Decision

All messages are built with the functions in [kit.js](../../packages/core/src/ui/kit.js), which return plain objects as the Discord API wants them. Embeds aren't used.

- The most important action is a button, the rest is in an overflow menu.
- Long help is in collapsible parts.
- Input is a dialog, with menus for choices and a checkbox before anything that can't be undone.
- `DISCORD_NEW_COMPONENTS=false` shows buttons and plain text instead of the parts from December 2026.

Names from people and songs go through `plain()`, so that they can't add links, mentions or formatting.

## What follows

- Discord can add a component, and we can use it the same day, before the library has a class for it.
- The simulator checks each message against the documented limits. A test repeats that without the newest parts.
- The newest parts couldn't be tried in a real server yet. The switch is there for that reason.

## Not chosen

- **The builders of discord.js**: more to write, and later than Discord itself.
