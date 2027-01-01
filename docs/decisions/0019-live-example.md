# 0019: Visitors use the real dashboard, with an invented system behind it

Status: accepted
Date: 2027-01-01

## Why

The website showed the dashboard as a picture. A picture gets old, and nobody can press it. Access to a real system would need a server, accounts and protection against misuse.

## Decision

The website builds the dashboard a second time, to `/demo/`, and shows it in a frame. The pages are the same code. Only the start differs: [demo/main.tsx](../../apps/dashboard/demo/main.tsx) puts [an invented system](../../apps/dashboard/demo/world.ts) in the place of the API. It answers in the browser, with the types of the contract, and forgets everything on a reload.

The bots in it play the three loops of the website. The frame says which one, and the website makes the sound.

The frame loads when someone gets near it, so the top of the page stays as light as before. Links that lead to Discord or to a download only show a message.

## What follows

- A new page of the dashboard is on the website with the next build.
- A new route of the API needs an answer in [demo/server.ts](../../apps/dashboard/demo/server.ts). A test reads all requests of the dashboard and names the ones without an answer.
- The example repeats some rules of the core in a simple form. It is for looking and trying, not for testing rules. That is what the [simulator](0014-simulator.md) does.
- The website needs the dashboard to be built, and about 230 kB more (compressed) for visitors who scroll that far.

## Not chosen

- **The simulator on a server**: it has to run all the time, and visitors would change things for each other.
- **The pages inside the website without a frame**: the styles of both would mix, and dialogs would cover the whole website.
- **A copy made for the website**: it would promise things that the real one doesn't do.
