import { BadRequestException } from "@nestjs/common";
import type { Request } from "express";

type BrowserAuthState = {
  returnTo: string | null;
};

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
export const AUTH_MESSAGE_TYPE = "umc:auth:discord";

function escapeForHtmlJson(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function normalizeAbsoluteUrl(value: string) {
  try {
    const parsed = new URL(String(value).trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function parseAllowedOrigins() {
  return new Set(
    [
      process.env.API_AUTH_ALLOWED_RETURN_TO_ORIGINS || "",
      process.env.API_FRONTEND_URL || "",
    ]
      .flatMap((value) => value.split(","))
      .map((value) => value.trim())
      .filter(Boolean),
  );
}

function tryDecodeState(value: string | null | undefined): BrowserAuthState | null {
  if (!value) {
    return null;
  }

  try {
    const decoded = Buffer.from(String(value), "base64url").toString("utf8");
    const parsed = JSON.parse(decoded);
    return {
      returnTo:
        typeof parsed?.returnTo === "string" && parsed.returnTo.trim() !== ""
          ? parsed.returnTo.trim()
          : null,
    };
  } catch {
    return null;
  }
}

export function encodeBrowserAuthState(returnTo: string) {
  return Buffer.from(
    JSON.stringify({
      returnTo,
    }),
    "utf8",
  ).toString("base64url");
}

export function resolveBrowserAuthReturnTo(request: Request) {
  const explicitReturnTo =
    typeof request.query.return_to === "string"
      ? request.query.return_to
      : typeof request.query.returnTo === "string"
        ? request.query.returnTo
        : null;
  const stateReturnTo = tryDecodeState(
    typeof request.query.state === "string" ? request.query.state : null,
  )?.returnTo;

  const requested = explicitReturnTo || stateReturnTo;
  if (!requested) {
    return null;
  }

  const parsed = normalizeAbsoluteUrl(requested);
  if (!parsed) {
    throw new BadRequestException(
      "The browser return_to URL must be an absolute http(s) URL.",
    );
  }

  const allowedOrigins = parseAllowedOrigins();
  if (allowedOrigins.size > 0) {
    if (!allowedOrigins.has(parsed.origin)) {
      throw new BadRequestException(
        `The return_to origin ${parsed.origin} is not allowed.`,
      );
    }

    return parsed.toString();
  }

  if (
    process.env.NODE_ENV === "production" &&
    !LOCAL_HOSTS.has(parsed.hostname.toLowerCase())
  ) {
    throw new BadRequestException(
      "Configure API_AUTH_ALLOWED_RETURN_TO_ORIGINS or API_FRONTEND_URL to enable browser auth redirects in production.",
    );
  }

  return parsed.toString();
}

export function renderBrowserAuthCompletionPage(options: {
  returnTo: string;
  payload: unknown;
}) {
  const serializedPayload = escapeForHtmlJson(options.payload);
  const serializedReturnTo = escapeForHtmlJson(options.returnTo);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Ultimate Music Controller Auth</title>
    <style>
      :root {
        color-scheme: dark;
        font-family: "Segoe UI", sans-serif;
      }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background:
          radial-gradient(circle at top, rgba(247, 148, 30, 0.25), transparent 45%),
          linear-gradient(180deg, #0d1321, #060914 70%);
        color: #f5efe6;
      }
      .panel {
        width: min(28rem, calc(100vw - 2rem));
        padding: 1.5rem;
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 1.25rem;
        background: rgba(12, 18, 34, 0.88);
        box-shadow: 0 24px 80px rgba(0, 0, 0, 0.45);
      }
      .eyebrow {
        font-size: 0.72rem;
        letter-spacing: 0.24em;
        text-transform: uppercase;
        color: #ffb05c;
      }
      h1 {
        margin: 0.6rem 0 0.4rem;
        font-size: 1.6rem;
      }
      p {
        margin: 0;
        color: rgba(245, 239, 230, 0.72);
        line-height: 1.55;
      }
    </style>
  </head>
  <body>
    <div class="panel">
      <div class="eyebrow">Discord Authentication</div>
      <h1>Session captured</h1>
      <p>You can close this window if it does not close automatically.</p>
    </div>
    <script>
      const payload = ${serializedPayload};
      const returnTo = ${serializedReturnTo};
      const targetOrigin = new URL(returnTo).origin;
      const message = {
        type: ${JSON.stringify(AUTH_MESSAGE_TYPE)},
        payload,
      };

      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(message, targetOrigin);
          window.close();
        }
      } catch {}

      const encoded = encodeURIComponent(
        btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
      );
      const separator = returnTo.includes("#") ? "&" : "#";
      window.location.replace(\`\${returnTo}\${separator}discord_auth=\${encoded}\`);
    </script>
  </body>
</html>`;
}
