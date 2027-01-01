# 0012: Programs sign their requests and have areas

Status: accepted
Date: 2027-01-01

## Why

A shop or another bot wants to create codes or look up a subscription. A key in a header easily ends up in log files, and not every program should be able to do everything.

## Decision

Each program has an ID, a secret and areas: `read`, `subscriptions`, `bots`, `tokens`, `licenses`, `system`. It signs time, a random value, method, path and body with HMAC-SHA256. See [the API](../api.md#programs).

## What follows

- An overheard request can't be used again: the random value counts once, the time only for five minutes.
- System owners create programs in the dashboard. The secret is shown once and stored encrypted, because checking a signature needs it.
- Calling the API by hand needs a small script.

## Not chosen

- **OAuth for programs**: a second login system for a handful of programs.
- **Mutual TLS**: hard to use behind most hosts.
