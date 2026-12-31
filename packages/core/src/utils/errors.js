/**
 * An error whose message is written for the person who caused it. Anything else that is thrown is a
 * bug or an outage: users see a general message and the details go to the log.
 */
export class DomainError extends Error {
  /** @param {"INVALID" | "NOT_FOUND" | "CONFLICT" | "FORBIDDEN" | "UNAVAILABLE"} code */
  constructor(code, message, options) {
    super(message, options);
    this.name = "DomainError";
    this.code = code;
  }
}

export const invalid = (message) => new DomainError("INVALID", message);
export const notFound = (message) => new DomainError("NOT_FOUND", message);
export const conflict = (message) => new DomainError("CONFLICT", message);
export const forbidden = (message) => new DomainError("FORBIDDEN", message);
export const unavailable = (message, cause) => new DomainError("UNAVAILABLE", message, { cause });

/** The text to show a user for any error. */
export function publicMessage(error, fallback = "Something went wrong. Please try again.") {
  return error instanceof DomainError ? error.message : fallback;
}
