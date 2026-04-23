import { Injectable, NotFoundException } from "@nestjs/common";
import SQLiteService from "../../../../shared/database/SQLiteService.js";
import SystemSettingsRepository from "../../../../shared/database/repositories/SystemSettingsRepository.js";

type SettingRecord = {
  key: string;
  rawValue: string;
  value: unknown;
  effectiveValue: unknown;
  updatedAt: string;
};

function tryParseValue(rawValue: string) {
  if (rawValue === "true") {
    return true;
  }
  if (rawValue === "false") {
    return false;
  }

  const trimmed = rawValue.trim();
  if (
    trimmed.startsWith("{") ||
    trimmed.startsWith("[") ||
    trimmed.startsWith('"') ||
    /^-?\d+(\.\d+)?$/.test(trimmed)
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return rawValue;
    }
  }

  return rawValue;
}

@Injectable()
export class SettingsService {
  private readonly repository = new SystemSettingsRepository();

  listAll(): SettingRecord[] {
    const rows = SQLiteService.all(
      `SELECT key, value_text, updated_at
       FROM system_settings
       ORDER BY key ASC`,
    );

    return rows.map((row: any) => this.mapRow(row));
  }

  getByKey(key: string) {
    const row =
      SQLiteService.get(
        `SELECT key, value_text, updated_at
         FROM system_settings
         WHERE key = ?`,
        [key],
      ) || null;
    if (!row) {
      throw new NotFoundException("Setting not found.");
    }

    return this.mapRow(row);
  }

  upsert(key: string, value: unknown) {
    if (typeof value === "boolean") {
      this.repository.setBoolean(key, value);
    } else if (typeof value === "string") {
      this.repository.setString(key, value);
    } else {
      this.repository.setJson(key, value);
    }

    return this.getByKey(key);
  }

  delete(key: string) {
    const result = SQLiteService.run(
      "DELETE FROM system_settings WHERE key = ?",
      [key],
    );
    if (!result?.changes) {
      throw new NotFoundException("Setting not found.");
    }

    return { deleted: true };
  }

  private mapRow(row: { key: string; value_text: string; updated_at: string }): SettingRecord {
    const parsed = tryParseValue(row.value_text);
    return {
      key: row.key,
      rawValue: row.value_text,
      value: parsed,
      effectiveValue:
        row.key === "system.owner_ids"
          ? this.resolveEffectiveOwners(parsed)
          : parsed,
      updatedAt: row.updated_at,
    };
  }

  private resolveEffectiveOwners(value: unknown) {
    const storedOwners = Array.isArray(value)
      ? value.map((entry) => String(entry))
      : [];
    const envOwners = (process.env.API_OWNER_IDS || process.env.OWNER_IDS || "")
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);

    return [...new Set([...storedOwners, ...envOwners])];
  }
}
