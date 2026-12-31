import { Body, type PipeTransform, Query } from "@nestjs/common";
import { z } from "zod";
import { InvalidInput } from "./errors.js";

/** For the problems that a schema has no words of its own for. */
const explain: z.core.$ZodErrorMap = ({ code, input }) =>
  input === undefined && code === "invalid_type" ? "This is missing." : undefined;

class SchemaPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}

  transform(value: unknown) {
    const result = this.schema.safeParse(value ?? {}, { error: explain });
    if (result.success) return result.data;
    throw new InvalidInput(
      Object.fromEntries(
        result.error.issues.map((issue) => [issue.path.join(".") || "body", issue.message]),
      ),
    );
  }
}

/** The body or the query, checked. Fields that a schema doesn't know are refused. */
export const Input = <T>(schema: z.ZodType<T>) => Body(new SchemaPipe(schema));
export const Search = <T>(schema: z.ZodType<T>) => Query(new SchemaPipe(schema));

export const discordId = z.string().regex(/^\d{17,20}$/, "This must be a Discord ID.");
export const duration = z.string().trim().min(2, "Give a time such as 7d or 1mo.").max(10);
export const page = z.coerce.number().int().min(0).max(10_000).default(0);
