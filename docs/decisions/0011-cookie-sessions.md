# 0011: The dashboard signs in with a cookie, not with a JWT

Status: accepted
Date: 2027-01-01

## Why

The dashboard kept an access token and a refresh token in the storage of the browser, where every script on the page can read them. Signing someone out didn't work until the token ended.

## Decision

After the login with Discord the browser gets a random value in a cookie: `HttpOnly`, `SameSite=Lax`, and `Secure` with HTTPS. The database has only its hash. A session ends 30 days after signing in, or at once when it is deleted.

Changes also need the header `X-Requested-With: umc`, which another site can't add. The Discord login uses `state` and PKCE, and its tokens aren't kept.

## What follows

- People see their signed-in browsers in **Account** and can sign them out.
- The rights are read at each request. Whoever loses a role loses it immediately.
- `API_JWT_SECRET` and similar settings are no longer read.
- The dashboard on another domain needs `DASHBOARD_URL` and has to belong to the same site for the cookie to be sent, for example `app.example.com` and `api.example.com`.

## Not chosen

- **Shorter JWTs**: still readable by scripts, and still valid after signing out.
