# 0017: The website is static, and its music is made in the browser

Status: accepted
Date: 2027-01-01

## Why

The website should show in seconds what several bots are good for, and let people hear the effects. Real songs would need licences.

## Decision

Astro writes plain HTML with small scripts for the examples. [sound.ts](../../apps/landing/src/scripts/sound.ts) makes three short loops with the Web Audio API. The effects use the values of the real FFmpeg filters.

Tests compare the page with the bots: each command and effect it names has to exist.

## What follows

- No licences, no sound files, and the page can be hosted anywhere.
- People, server and songs are invented, and the page says so.
- Astro's type checker needs TypeScript 6. Only this app uses it, through a catalog of its own.
- The link where people get a code is `PUBLIC_CONTACT_URL`. Without it the page doesn't show one.

## Not chosen

- **A page of the dashboard**: it would load React for people who only want to read.
- **Recorded examples**: rights to clear for each one.
