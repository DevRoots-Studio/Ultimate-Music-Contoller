const DISCORD_TOKEN_PATTERN =
  /\b[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{6,}\.[A-Za-z0-9_\-]{20,}\b/g;
const SECRET_KEY_PATTERN = /\b(?:sk|rk)-[A-Za-z0-9]{8,}\b/gi;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._\-+/=]+\b/gi;
const SECRET_ASSIGNMENT_PATTERN =
  /\b(MAIN_CONTROLLER_TOKEN|BOT_TOKEN|RAMADAN_GUARD_API_KEY|DEEPSEEK_API_KEY)\s*=\s*([^\s]+)/gi;

const REDACTED = "[REDACTED]";

function redactString(value) {
  return String(value)
    .replace(DISCORD_TOKEN_PATTERN, REDACTED)
    .replace(SECRET_KEY_PATTERN, REDACTED)
    .replace(BEARER_PATTERN, `Bearer ${REDACTED}`)
    .replace(SECRET_ASSIGNMENT_PATTERN, (_, key) => `${key}=${REDACTED}`);
}

function redactObject(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value !== "object") return value;

  if (seen.has(value)) {
    return "[Circular]";
  }

  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((entry) => redactObject(entry, seen));
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      redactObject(entry, seen),
    ]),
  );
}

class RedactionService {
  redactString(value) {
    return redactString(value);
  }

  redactValue(value) {
    if (value instanceof Error) {
      return {
        name: value.name,
        message: redactString(value.message),
        stack: value.stack ? redactString(value.stack) : null,
      };
    }

    return redactObject(value);
  }
}

export default new RedactionService();
