# 0014: A Discord that only exists on this computer

Status: accepted
Date: 2026-12-31

## Why

There is no test server any more, and tests that need a real one are slow and fail for reasons of their own.

## Decision

[apps/simulator](../../apps/simulator) has a pretended Discord: people, channels, voice, messages, dialogs. The real controller, music bots, core and API run against it. It refuses what Discord would refuse, for example a menu with 26 options or a message without an answer after three seconds.

`pnpm sim` opens it in the browser, with the dashboard next to it. The automatic tests use the same world. It keeps its data in a temporary folder and never reads `.env`.

## What follows

- The tests press the buttons as customers, listeners, system owners and strangers, and see what each of them sees.
- Limits are only as right as our reading of Discord's documentation. Before a large release, try it in a real server.
- Real sound over Discord's voice servers isn't covered.

## Not chosen

- **Mocking discord.js in each test**: such tests pass even when the message is invalid.
- **A test server with a second account**: automating a user account is against Discord's rules.
