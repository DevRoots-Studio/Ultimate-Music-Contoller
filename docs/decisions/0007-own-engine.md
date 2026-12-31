# 0007: Our own playback engine instead of DisTube

Status: accepted
Date: 2026-12-31

## Why

DisTube decides when a song ends, how a link is opened and what an error means. The music bot had grown a lot of code around it to notice silence, broken streams and lost connections, and to start again. The part that matters most was the one we could change least.

## Decision

[GuildPlayer](../../packages/player/src/engine/GuildPlayer.js) is the queue: what plays, what is next, what happens when it fails. [AudioOutput](../../packages/player/src/engine/audio.js) runs FFmpeg and gives sound to `@discordjs/voice`. Neither knows about Discord messages.

- A stream that breaks off goes on from the same second, with a fresh address, up to three times.
- After five songs in a row that don't play, the queue stops: something else is wrong.
- An effect or a jump restarts FFmpeg at the current second.
- Each new song raises a number. Work for an older number is thrown away, so quick clicks can't start two songs.

## What follows

- The queue, position, effect and volume survive a restart.
- The engine is tested with fake sound, in milliseconds.
- About 500 lines are ours. Changes at Discord's voice are still handled by discord.js.

## Not chosen

- **DisTube 5**, as before: the code around it would have stayed.
- **Lavalink**: good at large scale, but a Java server to run, and the sources would be its own.
