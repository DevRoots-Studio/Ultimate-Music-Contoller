# 0008: yt-dlp finds the streams, and the bots keep it up to date

Status: accepted
Date: 2026-12-31

## Why

Sites change how they hand out sound, and a program that worked yesterday stops. Whoever runs the bots can't wait for a release of ours each time.

## Decision

[YtDlp.js](../../packages/player/src/sources/YtDlp.js) downloads the official program into the data folder, checks it against the published checksum and looks for a new version each day. Searching on YouTube uses `youtubei.js`, which is faster, with yt-dlp as the second way. Spotify only gives names: the same song is looked up on YouTube by title, artist and length.

Links come from strangers, so:

- yt-dlp is only used for sites it knows. Its generic mode, which opens any address, is off.
- Direct links to files are only opened when they lead to a public address, also after a redirect.
- FFmpeg may only use web protocols and can't open files of this computer.
- At most six yt-dlp processes run at a time, each with a time limit.

## What follows

- A song that stopped working usually works again the next day, without a release.
- The first song after installing takes longer because of the download. `YTDLP_PATH` uses an installed one.
- Whether a site allows this use is up to those who run the bots.

## Not chosen

- **A library for each site**: more to maintain, and all of them break.
- **The version of a package manager**: often months old.
