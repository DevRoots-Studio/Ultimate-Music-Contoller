const REDACTED = "[REDACTED]";

const PATTERNS = [
  // Discord bot tokens
  [/\b[\w-]{20,}\.[\w-]{6,}\.[\w-]{20,}/g, REDACTED],
  [/\b(?:sk|rk)-[\w-]{8,}\b/gi, REDACTED],
  [/\b(Bearer|Bot)\s+[\w.\-+/=]{20,}/g, `$1 ${REDACTED}`],
  [/\b(\w*(?:TOKEN|SECRET|API_KEY|PASSWORD)\w*)\s*=\s*[^\s,;]+/g, `$1=${REDACTED}`],
];
/** Fields that are secret whatever they hold. */
const SECRET_FIELD = /^(?:.*(?:secret|password|cookies?|authorization|api_?key)|token|.*Token)$/i;

function redactString(value) {
  return PATTERNS.reduce((text, [pattern, to]) => text.replace(pattern, to), String(value));
}

function redactValue(value, seen = new WeakSet()) {
  if (typeof value === "string") return redactString(value);
  if (typeof value === "bigint") return value.toString();
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "[Circular]";
  seen.add(value);

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
      ...(value.code === undefined ? {} : { code: value.code }),
      ...(value.status === undefined ? {} : { status: value.status }),
      stack: value.stack ? redactString(value.stack) : null,
      ...(value.cause === undefined ? {} : { cause: redactValue(value.cause, seen) }),
    };
  }
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((entry) => redactValue(entry, seen));
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      typeof entry === "string" && SECRET_FIELD.test(key) ? REDACTED : redactValue(entry, seen),
    ]),
  );
}

/** Keeps secrets out of logs, audit rows and Discord messages. */
export default { redactString, redactValue: (value) => redactValue(value) };
