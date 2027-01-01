# 0005: A bot is a place in a subscription, not a Discord account

Status: accepted
Date: 2026-12-31

## Why

Discord can block an account, and a token can stop working. The customer has paid for a music bot, not for that account, and doesn't want to set up everything again.

## Decision

A bot is a row with a place in a subscription. The Discord account in it is a token from the stock, and it can be changed. Name, picture, permanent channel, volume, language, DJ role and queue stay with the place.

A token belongs to at most one place. The database enforces that. Tokens are encrypted with AES-256-GCM, with a key version, so that keys can be renewed.

## What follows

- **Change account** in the dashboard replaces a blocked bot, and customers only see that it's a new member of their server.
- The account ID comes from the token itself, so it can be known before the bot was ever online.
- Addresses and buttons use the ID of the account, because that is what people see in Discord. An old link to a bot stops working when its account changes.

## Not chosen

- **Copying the settings when a token changes**: one more thing to forget with each new setting.
