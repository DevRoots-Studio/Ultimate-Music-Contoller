# 0006: All music bots run in one process that keeps repairing itself

Status: accepted
Date: 2026-12-31

## Why

Node needs a lot of memory for each process, and most bots do nothing most of the time. But many bots in one process also share its problems, and each of them can lose its connection at any time.

## Decision

[Fleet](../../packages/player/src/Fleet.js) holds all bots of a process. The database says which bots should run. Every 30 seconds `reconcile` compares and starts or stops what differs, waiting longer after each failed try: 30 seconds, 1, 5 and 15 minutes.

Bots share the parts that aren't theirs: the search, the cache of streams, the core. The voice library gets a group for each bot, because otherwise two bots in one server would share a connection.

When someone asks for a song and has no bot in their channel, all free bots see it. They agree through a claim in the fleet, and one answers.

## What follows

- After a crash, a lost connection or a change in the database, the right bots are online again without help.
- A crash of the process stops all music for a moment. The queue is saved every 30 seconds and goes on.
- With many hundreds of bots one process won't be enough. Then a fleet needs to know which bots are its own.

## Not chosen

- **A process for each bot**: too much memory for what it protects from.
- **Discord sharding**: solves another problem, one account in thousands of servers.
