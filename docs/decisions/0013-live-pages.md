# 0013: Pages stay current through one event stream, only while they are visible

Status: accepted
Date: 2027-01-01

## Why

Someone skips a song in Discord, and the dashboard should show it. Asking every second is slow and busy at the same time.

## Decision

The API has one stream of server-sent events. An event only says what changed (`bot`, `player`, `change`) and its ID, and only goes to people who may see it. The page then loads that part again through the normal routes, where rights are checked.

The page listens only while its tab is visible, and closes the stream when it is left.

## What follows

- Events contain nothing secret, and there's one way to load data.
- When a tab becomes visible again it loads everything once.
- Browsers allow six connections to a site over HTTP/1.1. Hidden tabs with open streams used them up and blocked the page, hence the rule.

## Not chosen

- **WebSockets**: only one direction is needed, and proxies handle them worse.
