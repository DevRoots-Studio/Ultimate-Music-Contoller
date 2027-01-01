import type { Core } from "@umc/core/Core.js";
import type { ApiConfig } from "./config.js";

export type { ApiConfig, Core };

/** Names for what the application gives to its parts. */
export const CORE = Symbol("Core");
export const CONFIG = Symbol("ApiConfig");
