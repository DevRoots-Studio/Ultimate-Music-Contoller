import fs from "node:fs";
import KeyringProvider from "../security/KeyringProvider.js";
import { mapLimit } from "../utils/helpers.js";
import logger from "../utils/logger.js";

const PROMPT_FILE = new URL("./RAMADAN_GUARD_SYSTEM_PROMPT.md", import.meta.url);
const TIMEOUT_MS = 12_000;
const CACHE_MS = 24 * 60 * 60_000;
const CACHE_SIZE = 2_000;
const UNAVAILABLE = { allowed: false, reason: "The content check is unavailable right now." };

function readAnswer(content) {
  try {
    const answer = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/gi, "").trim());
    if (typeof answer.allowed !== "boolean") return null;
    return answer.allowed
      ? { allowed: true }
      : { allowed: false, reason: String(answer.reason ?? "").slice(0, 200) || null };
  } catch {
    return null;
  }
}

/**
 * Ramadan mode: asks a language model whether a song is religious content. When it can't be asked,
 * the answer is no.
 */
export class ContentGuardService {
  constructor(core) {
    this.core = core;
    this.cache = new Map();
    this.prompt = null;
  }

  get isEnabled() {
    return this.core.settings.ramadanMode;
  }

  get isConfigured() {
    return Boolean(this._key());
  }

  /** @param {{ title: string, url?: string }[]} songs @returns the same number of answers */
  async checkAll(songs) {
    const results = await mapLimit(songs, 5, (song) => this.check(song));
    return results.map((result) => (result.status === "fulfilled" ? result.value : UNAVAILABLE));
  }

  /** @returns {Promise<{ allowed: boolean, reason?: string | null }>} */
  async check({ title, url = "" }) {
    const cacheKey = `${title}\n${url}`.toLowerCase();
    const cached = this.cache.get(cacheKey);
    if (cached && cached.until > Date.now()) return cached.answer;

    const answer = await this._ask(`Resolved title: ${title}${url ? `\nURL: ${url}` : ""}`);
    if (!answer) return UNAVAILABLE;
    if (this.cache.size >= CACHE_SIZE) this.cache.delete(this.cache.keys().next().value);
    this.cache.set(cacheKey, { answer, until: Date.now() + CACHE_MS });
    return answer;
  }

  async _ask(request) {
    const key = this._key();
    if (!key) return null;
    const base =
      process.env.RAMADAN_GUARD_API_BASE_URL ||
      process.env.DEEPSEEK_API_BASE_URL ||
      "https://api.deepseek.com";
    try {
      this.prompt ??= fs.readFileSync(PROMPT_FILE, "utf8");
      const response = await fetch(`${base.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: process.env.RAMADAN_GUARD_MODEL || "deepseek-chat",
          messages: [
            { role: "system", content: this.prompt },
            { role: "user", content: request.slice(0, 1_000) },
          ],
          temperature: 0,
          max_tokens: 150,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`the service answered ${response.status}`);
      const data = await response.json();
      return readAnswer(data.choices?.[0]?.message?.content ?? "");
    } catch (error) {
      logger.warn(`Content check failed: ${error.message}`, "ContentGuard");
      return null;
    }
  }

  _key() {
    return KeyringProvider.getOptionalSecret("RAMADAN_GUARD_API_KEY", "DEEPSEEK_API_KEY");
  }
}
