# 0016: The API delivers the dashboard

Status: accepted
Date: 2027-01-01

## Why

A dashboard on its own address needs a second host, rules for foreign origins and cookies between sites. Most installations have one computer.

## Decision

The API serves the built files of `apps/dashboard/dist` on its own address. `pnpm start` builds and starts everything: controller, music bots, API, dashboard, on one port. By default only this computer can reach it (`127.0.0.1`).

## What follows

- One process, one address, one certificate. A strict content policy is possible.
- For a separate host, build with `VITE_API_URL` and set `DASHBOARD_URL`.
- To make it public, put a proxy with HTTPS before it and set `API_PUBLIC_URL` and `API_TRUST_PROXY`.

## Not chosen

- **Next.js or another server for pages**: the pages are behind a login and need no search engine.
