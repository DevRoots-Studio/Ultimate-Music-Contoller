# 0017: The website is static, and its music is made in the browser

Status: accepted
Date: 2027-01-01

## Why

The website should show in seconds what several bots are good for, and let people hear the effects. Real songs would need licences.

## Decision

Astro writes plain HTML with small scripts for the examples. [sound.ts](../../apps/landing/src/scripts/sound.ts) makes three short loops with the Web Audio API. The effects use the values of the real FFmpeg filters.

The opening is the logo as a place: a field of hexagon columns, drawn with WebGL. Each example channel is an island with one colour, and that colour means the same channel on the whole page. The columns of an island follow the real sound. The field starts when the page is loaded and idle. [field.webp](../../apps/landing/public/field.webp) stands there until then, and for good where there is no fast WebGL. With reduced motion the field stands still.

[field.ts](../../apps/landing/src/scripts/field.ts) draws it without a library, because it's one shape many times. The graphics card works out the heights, only visible columns are drawn, and it draws 30 pictures a second while nothing happens. Outside the window it stops.

The footer names DevRoots as the maker and links to the team.

Tests compare the page with the bots: each command and effect it names has to exist.

## What follows

- No licences, no sound files, and the page can be hosted anywhere.
- People, server and songs are invented, and the page says so.
- Astro's type checker needs TypeScript 6. Only this app uses it, through a catalog of its own.
- The link where people get a code is `PUBLIC_CONTACT_URL`. Without it the page doesn't show one.

## Not chosen

- **three.js for the field**: how it was first drawn. That was 574 kB of script, drew 3.8 million triangles for each picture and kept a mid-range graphics card at 98 %. The own code is 11 kB, draws about 4 % of the triangles and looks the same.
- **A page of the dashboard**: it would load React for people who only want to read.
- **A dark page with one bright green**: the first version. It looked like every other bot website.
- **A video for the opening**: larger than the code, and it couldn't react to a click.
- **Recorded examples**: rights to clear for each one.
