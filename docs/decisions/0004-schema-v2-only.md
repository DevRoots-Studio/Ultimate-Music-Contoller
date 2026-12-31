# 0004: Only the second version of the tables exists

Status: accepted
Date: 2026-12-31

## Why

The database was being moved from one set of tables to another. Scripts to copy, compare, cut over and finish were still there, and the code had to expect both.

## Decision

Version 2 is the only one. [migrations.js](../../packages/core/src/database/migrations.js) moves an old database over when it is first opened: it makes a backup, runs the old files, copies, compares the counts and only then drops the old tables. Migrations are SQL files that run once, in the order of their number.

SQLite stays, through `better-sqlite3`, in WAL mode.

## What follows

- The scripts and the checks for both sides are gone.
- There is no way back other than the backup, which lies in `database/backups`.
- A migration that was released isn't changed. The next one repairs it.

## Not chosen

- **PostgreSQL**: a server to run and to back up, for a system that is one process on one computer. The repositories would be the place to change that.
