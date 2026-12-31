/**
 * Ramadan Content Guard Service
 * Uses AI to classify play requests: allow Islamic content only, prohibit music.
 * Used when Ramadan mode is enabled (config: ramadan_mode_enabled).
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import logger from "../utils/logger.js";
import KeyringProvider from "../security/KeyringProvider.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GUARD_LOG_PREFIX = "RamadanContentGuard";

/** @type {string|null} */
let _systemPromptCache = null;

/**
 * Load the comprehensive system prompt from the markdown file.
 * @returns {string}
 */
function getSystemPrompt() {
  if (_systemPromptCache) return _systemPromptCache;
  const promptPath = path.join(__dirname, "RAMADAN_GUARD_SYSTEM_PROMPT.md");
  try {
    _systemPromptCache = fs.readFileSync(promptPath, "utf-8");
  } catch (e) {
    logger.warn(
      "Ramadan guard system prompt file not found, using fallback",
      GUARD_LOG_PREFIX,
    );
    _systemPromptCache = `You are a content classifier for Ramadan mode. Allow only: Quran recitation, tafsir, prophet stories, Islamic lectures, nasheeds (Islamic vocal-only), adhan, du'a. Prohibit: any music, secular songs, entertainment. Respond ONLY with JSON: {"allowed": true} or {"allowed": false, "reason": "short reason"}.`;
  }
  return _systemPromptCache;
}

/**
 * Call DeepSeek Chat Completions API (OpenAI-compatible).
 * @param {string} userMessage
 * @returns {Promise<{ allowed: boolean, reason?: string }>}
 */
async function callAI(userMessage) {
  const apiKey = KeyringProvider.getOptionalSecret(
    "RAMADAN_GUARD_API_KEY",
    "DEEPSEEK_API_KEY",
  );

  // Official base URL per https://api-docs.deepseek.com/ — use /v1 only for OpenAI-compatible clients
  const baseUrl =
    process.env.DEEPSEEK_API_BASE_URL || "https://api.deepseek.com";

  if (!apiKey) {
    logger.warn(
      "DEEPSEEK_API_KEY not set; Ramadan guard denying request by default",
      GUARD_LOG_PREFIX,
    );
    return {
      allowed: false,
      reason: "Content check is not configured (missing API key).",
    };
  }

  const systemPrompt = getSystemPrompt();
  const url = `${baseUrl.replace(/\/$/, "")}/chat/completions`;

  const body = {
    model: process.env.RAMADAN_GUARD_MODEL || "deepseek-chat",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ],
    temperature: 0.1,
    max_tokens: 150,
  };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      logger.error(
        `DeepSeek API error ${res.status}: ${errText}`,
        GUARD_LOG_PREFIX,
      );
      return {
        allowed: false,
        reason: "Content check temporarily unavailable.",
      };
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content?.trim() || "";

    const parsed = parseAIResponse(content);
    return parsed;
  } catch (err) {
    logger.error(
      `Ramadan guard API request failed: ${err.message}`,
      GUARD_LOG_PREFIX,
      err,
    );
    return {
      allowed: false,
      reason: "Content check temporarily unavailable.",
    };
  }
}

/**
 * Parse AI response into { allowed, reason? }.
 * @param {string} content
 * @returns {{ allowed: boolean, reason?: string }}
 */
function parseAIResponse(content) {
  const fallback = { allowed: false, reason: "Could not verify content." };
  try {
    // Strip markdown code blocks if present
    let raw = content
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const obj = JSON.parse(raw);
    if (typeof obj.allowed !== "boolean") return fallback;
    const result = { allowed: obj.allowed };
    if (obj.allowed === false && typeof obj.reason === "string") {
      result.reason = obj.reason.slice(0, 200);
    }
    return result;
  } catch {
    return fallback;
  }
}

/**
 * Classify a play request. Use when Ramadan mode is enabled.
 * @param {string} query - Raw user input: search keywords or YouTube URL.
 * @param {{ title?: string, url?: string }} [options] - Optional resolved title (and URL) when query is a link.
 * @returns {Promise<{ allowed: boolean, reason?: string }>}
 */
export async function classify(query, options = {}) {
  const { title, url } = options;
  let userMessage = query;

  if (title) {
    userMessage = `User request: ${query}\n\nResolved title: ${title}`;
    if (url) userMessage += `\nURL: ${url}`;
  } else if (url && query === url) {
    userMessage = `User requested this URL (no title resolved): ${url}`;
  }

  return await callAI(userMessage);
}

export { getSystemPrompt };
