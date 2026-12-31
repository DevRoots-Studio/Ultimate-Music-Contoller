import { ThrottlerException } from "@nestjs/throttler";

export const LIMITS = [{ name: "default", ttl: 60_000, limit: 300 }];
export const tooMany = () => new ThrottlerException();
