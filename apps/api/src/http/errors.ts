import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";
import { DomainError } from "@umc/core/utils/errors.js";
import logger from "@umc/core/utils/logger.js";
import type { Request, Response } from "express";
import type { ErrorBody } from "../contract.js";

const STATUS: Record<string, number> = {
  INVALID: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNAVAILABLE: 503,
};
const CODES: Record<number, string> = {
  ...Object.fromEntries(Object.entries(STATUS).map(([code, status]) => [status, code])),
  413: "TOO_LARGE",
  429: "TOO_MANY_REQUESTS",
};

/** An answer that points to single fields of a form. */
export class InvalidInput extends Error {
  constructor(readonly fields: Record<string, string>) {
    super(Object.values(fields)[0] ?? "The request isn't complete.");
  }
}

export class Unauthorized extends Error {}

function describe(error: unknown): { status: number; body: ErrorBody } {
  const answer = (status: number, message: string, fields?: Record<string, string>) => ({
    status,
    body: {
      error: { code: CODES[status] ?? "ERROR", message, ...(fields ? { fields } : {}) },
    },
  });
  if (error instanceof DomainError) return answer(STATUS[error.code] ?? 400, error.message);
  if (error instanceof InvalidInput) return answer(400, error.message, error.fields);
  if (error instanceof Unauthorized) return answer(401, error.message);
  if (error instanceof ThrottlerException) {
    return answer(429, "Too many requests. Wait a minute and try again.");
  }
  if (error instanceof HttpException) {
    const status = error.getStatus();
    return answer(status, status === 404 ? "There is nothing at this address." : error.message);
  }
  // Errors of the body parser carry a status, for example for JSON that can't be read.
  const status = Number((error as { status?: unknown } | null)?.status);
  if (status === 413) return answer(413, "The request is too large.");
  if (status >= 400 && status < 500) return answer(status, "The request can't be read.");
  return answer(500, "Something went wrong. The details are in the log of the server.");
}

/** Every error leaves the API in the same form, and what is unexpected only goes to the log. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const { status, body } = describe(error);
    if (status === 500) {
      const { method, path } = http.getRequest<Request>();
      logger.error(`${method} ${path} failed`, "API", error);
    }
    if (response.headersSent) response.end();
    else response.status(status).json(body);
  }
}
