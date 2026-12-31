declare module "passport-custom" {
  import type { Strategy as PassportStrategy } from "passport-strategy";
  import type { Request } from "express";

  export class Strategy extends PassportStrategy {
    constructor(
      verify: (
        request: Request,
        done: (error: unknown, user?: unknown) => void,
      ) => void,
    );
  }
}
