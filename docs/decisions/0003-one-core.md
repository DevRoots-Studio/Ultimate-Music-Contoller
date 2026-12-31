# 0003: One core has the rules, and nothing else changes data

Status: accepted
Date: 2026-12-31

## Why

The rules were in large manager classes of the controller, with a layer of services that only passed calls on to them. The API therefore needed a running controller to change anything, and a rule could be found only by reading all of it.

## Decision

[Core](../../packages/core/src/Core.js) has one service for each concern: subscriptions, bots, tokens, licences, access, settings, audit, notifications, system. A service checks, writes in one transaction, adds to the audit log and tells the fleet. Discord, the API and the simulator create a core and call the same methods.

Only services use repositories, and only repositories contain SQL. An error that people may read is made with [errors.js](../../packages/core/src/utils/errors.js). All other errors are logged, and people see a general message.

## What follows

- A rule is changed in one place and is valid everywhere.
- Tests use the core with a database in memory.
- A service must not know who shows its result: no components and no HTTP inside.

## Not chosen

- **The controller as the API of everything**: then the dashboard would stop whenever Discord does.
- **An event bus between all parts**: nobody could follow what a click does. The core only sends a few events for [live pages](0013-live-pages.md).
