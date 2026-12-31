# API

Address: `http://localhost:3001/api/v1`. Everything is JSON. The shapes of all answers are in [contract.ts](../apps/api/src/contract.ts).

## Errors

An error has a status, a `code` and a `message` that can be shown to people. Wrong input also names the `fields`.

| Status | Meaning                                                                                |
| ------ | -------------------------------------------------------------------------------------- |
| 400    | Something in the input is wrong                                                        |
| 401    | Not signed in, or the signature is wrong                                               |
| 403    | Signed in, but not allowed. Also for IDs that don't exist, so that nobody can try them |
| 404    | Doesn't exist (only told to those who may know)                                        |
| 409    | Doesn't fit the current state, for example a second freeze                             |
| 429    | Too many requests                                                                      |

## Routes

|                                                                                                                                                     | Who                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `GET /health`                                                                                                                                       | Everyone                                         |
| `GET /auth/login`, `GET /auth/callback`, `POST /auth/logout`                                                                                        | Everyone                                         |
| `GET /me`, `GET /me/sessions`, `DELETE /me/sessions/:id`                                                                                            | Signed-in people                                 |
| `GET /events`                                                                                                                                       | Signed-in people. A stream of server-sent events |
| `POST /redeem/check`, `POST /redeem`, `GET /redeem/history`                                                                                         | Signed-in people                                 |
| `GET /subscriptions/mine`                                                                                                                           | Signed-in people                                 |
| `GET /subscriptions/:id`, `POST …/start`, `…/stop`, `…/restart`                                                                                     | Admins                                           |
| `PATCH /subscriptions/:id`, `POST …/freeze`, `…/unfreeze`, `…/transfer`, `…/admins`, `DELETE …/admins/:userId`                                      | Owners                                           |
| `GET /subscriptions`, `POST /subscriptions`, `DELETE /subscriptions/:id`, `POST …/extend`, `…/reduce`, `…/cancel`, `…/restore`, `…/limit`, `…/bots` | System owners                                    |
| `GET /bots/:id`, `POST …/start`, `…/stop`, `…/restart`, `PATCH …/profile`, `POST …/profile/copy`, `GET …/player`, `POST …/player`                   | Admins                                           |
| `POST /bots/:id/move`, `PUT /bots/:id/account`, `DELETE /bots/:id`                                                                                  | System owners                                    |
| `/tokens`, `/licenses`, `/system`                                                                                                                   | System owners                                    |

Tokens go in and never come out.

## Browsers

Signing in sets the cookie `umc_session`. Every request that changes something also needs the header `X-Requested-With: umc`.

## Programs

A system owner creates a program in the dashboard (**Settings → Programs**) or with:

```bash
pnpm setup:service-account --id my-shop --name "My shop" --scopes read,licenses
```

The secret is shown once. The areas are `read`, `subscriptions`, `bots`, `tokens`, `licenses` and `system`. Looking at something needs `read`, changing it needs its area. Programs can't use routes about "me", and can't create other programs.

Each request is signed:

```js
import { createHmac, randomUUID } from "node:crypto";

async function call(method, path, body) {
  const text = body === undefined ? "" : JSON.stringify(body);
  const timestamp = String(Date.now());
  const nonce = randomUUID();
  // The path has to be complete, with /api/v1 and the part after the question mark.
  const signature = createHmac("sha256", process.env.UMC_SECRET)
    .update([timestamp, nonce, method, path, Buffer.from(text).toString("base64url")].join("."))
    .digest("hex");
  const response = await fetch(`http://localhost:3001${path}`, {
    method,
    headers: {
      ...(text ? { "content-type": "application/json" } : {}),
      "x-service-client-id": "my-shop",
      "x-service-timestamp": timestamp,
      "x-service-nonce": nonce,
      "x-service-signature": signature,
    },
    ...(text ? { body: text } : {}),
  });
  return response.json();
}

await call("GET", "/api/v1/subscriptions?page=0");
```

The clocks may differ by five minutes. A nonce works once. Pages of long lists count from 0.
