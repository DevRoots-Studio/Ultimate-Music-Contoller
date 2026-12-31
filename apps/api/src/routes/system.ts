import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Res,
} from "@nestjs/common";
import { LOG_CATEGORIES } from "@umc/core/services/AuditService.js";
import { LOCALES } from "@umc/core/services/SettingsService.js";
import { RESET_SCOPES } from "@umc/core/services/SystemService.js";
import { forbidden } from "@umc/core/utils/errors.js";
import type { Response } from "express";
import { z } from "zod";
import { SCOPES, ServiceAccounts } from "../auth/ServiceAccounts.js";
import { Sessions } from "../auth/Sessions.js";
import type {
  AuditEntry,
  LogChannel,
  Person,
  ServiceAccount,
  Settings,
  Stats,
  Upkeep,
  User,
} from "../contract.js";
import { type Actor, Allow, Area, CurrentActor } from "../http/access.js";
import { discordId, Input, Search } from "../http/input.js";
import { CORE, type Core } from "../tokens.js";
import { personView } from "../views.js";

const strings = (values: readonly string[]) => values as [string, ...string[]];
const auditQuery = z.strictObject({
  category: z.enum(strings(Object.keys(LOG_CATEGORIES))).optional(),
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
const settings = z
  .strictObject({
    ownerIds: z.array(discordId).max(25),
    ramadanMode: z.boolean(),
    newComponents: z.boolean(),
    defaultLocale: z.enum(strings(LOCALES)),
    accentColor: z.string().max(7).nullable(),
  })
  .partial();
const channel = z.strictObject({ channelId: discordId.nullable() });
const reset = z.strictObject({
  scope: z.enum(strings(RESET_SCOPES)),
  confirm: z.literal("RESET", "Write RESET to go on."),
});
const userChange = z.strictObject({ disabled: z.boolean() });
const scopes = z.array(z.enum(strings(SCOPES))).min(1, "Choose at least one scope.");
const program = z.strictObject({
  id: z.string().regex(/^[\w:-]{3,64}$/, "Use 3 to 64 letters, digits, : _ or -."),
  name: z.string().trim().min(1).max(120),
  scopes,
});
const programChange = z.strictObject({
  name: z.string().trim().min(1).max(120),
  scopes,
  disabled: z.boolean(),
});

@Allow("system")
@Area("system")
@Controller("system")
export class SystemController {
  constructor(
    @Inject(CORE) private readonly core: Core,
    @Inject(Sessions) private readonly sessions: Sessions,
    @Inject(ServiceAccounts) private readonly services: ServiceAccounts,
  ) {}

  @Get("stats")
  stats(): Stats {
    const { subscriptions, bots, tokens, licenses, music, process } = this.core.system.stats();
    const { total, online, playing, listeners, problems } = bots;
    return {
      subscriptions,
      bots: { total, online, playing, listeners, problems },
      tokens,
      licenses: { total: licenses.total, active: licenses.active ?? 0 },
      topTracks: music.topTracks,
      playsPerDay: music.playsPerDay,
      process: {
        uptimeSeconds: process.uptimeSeconds,
        memoryBytes: process.memoryBytes,
        node: process.node,
      },
    };
  }

  @Get("audit")
  audit(@Search(auditQuery) query: z.infer<typeof auditQuery>): {
    items: AuditEntry[];
    hasMore: boolean;
  } {
    const { limit, category = null, before = null } = query;
    const found = this.core.audit.list({ limit: limit + 1, category, before }) as AuditEntry[];
    const items = found.slice(0, limit).map((entry) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      category: entry.category,
      action: entry.action,
      status: entry.status,
      userId: entry.userId,
      botId: entry.botId,
      subscriptionId: entry.subscriptionId,
      licenseCode: entry.licenseCode,
      details: entry.details,
    }));
    return { items, hasMore: found.length > limit };
  }

  /** Names for IDs in lists. */
  @Get("people/:id")
  person(@Param("id") id: string): Promise<Person> {
    return personView(this.core, id);
  }

  @Get("upkeep")
  upkeep(): Upkeep {
    const { ok, issues } = this.core.system.validate();
    return {
      ok,
      issues: issues.map(({ problem, count, canRepair }) => ({ problem, count, canRepair })),
      backups: this.core.system.listBackups(),
    };
  }

  @HttpCode(200)
  @Post("repair")
  repair(@CurrentActor() actor: Actor) {
    return { repaired: this.core.system.repair({ by: actor.by }).repaired };
  }

  @Post("backups")
  async backup(@CurrentActor() actor: Actor) {
    return this.core.system.backup({ by: actor.by });
  }

  /** The whole database. The tokens in it are encrypted, the key is only in the environment. */
  @Get("backups/:name")
  download(@CurrentActor() actor: Actor, @Param("name") name: string, @Res() response: Response) {
    const file = this.core.system.backupFile(name);
    this.core.audit.log({
      ...{ category: "high", action: "Backup downloaded", by: actor.by, details: { name } },
    });
    response.download(file, name);
  }

  @HttpCode(200)
  @Post("reset")
  async reset(@CurrentActor() actor: Actor, @Input(reset) { scope }: z.infer<typeof reset>) {
    const { backup } = await this.core.system.reset(scope, { by: actor.by });
    return { backup: backup.name };
  }

  @Get("settings")
  settings(): Settings {
    return this.core.settings.all() as Settings;
  }

  @Patch("settings")
  update(
    @CurrentActor() actor: Actor,
    @Input(settings) changes: z.infer<typeof settings>,
  ): Settings {
    return this.core.settings.update(changes, { by: actor.by }) as Settings;
  }

  @Get("log-channels")
  channels(): LogChannel[] {
    return this.core.audit.channels();
  }

  /** Null switches the category off. */
  @Put("log-channels/:category")
  setChannel(
    @CurrentActor() actor: Actor,
    @Param("category") category: string,
    @Input(channel) { channelId }: z.infer<typeof channel>,
  ): LogChannel[] {
    this.core.audit.setChannel(category as never, channelId, { by: actor.by });
    return this.core.audit.channels();
  }

  @Get("users")
  users(): User[] {
    return this.sessions.users();
  }

  @Patch("users/:id")
  updateUser(
    @CurrentActor() actor: Actor,
    @Param("id") id: string,
    @Input(userChange) { disabled }: z.infer<typeof userChange>,
  ): User[] {
    this.sessions.setDisabled(id, disabled, actor.by);
    return this.sessions.users();
  }

  // A program can't make other programs, or a stolen key could make itself a better one.

  @Get("programs")
  programs(): ServiceAccount[] {
    return this.services.list();
  }

  @Allow("system")
  @Post("programs")
  createProgram(@CurrentActor() actor: Actor, @Input(program) input: z.infer<typeof program>) {
    requirePerson(actor);
    return this.services.create(
      { ...input, scopes: input.scopes as ServiceAccount["scopes"] },
      actor.by,
    );
  }

  @Patch("programs/:id")
  updateProgram(
    @CurrentActor() actor: Actor,
    @Param("id") id: string,
    @Input(programChange) input: z.infer<typeof programChange>,
  ): ServiceAccount {
    requirePerson(actor);
    return this.services.update(
      id,
      { ...input, scopes: input.scopes as ServiceAccount["scopes"] },
      actor.by,
    );
  }

  @Post("programs/:id/secret")
  rotate(@CurrentActor() actor: Actor, @Param("id") id: string) {
    requirePerson(actor);
    return this.services.rotate(id, actor.by);
  }

  @HttpCode(204)
  @Delete("programs/:id")
  removeProgram(@CurrentActor() actor: Actor, @Param("id") id: string) {
    requirePerson(actor);
    this.services.remove(id, actor.by);
  }
}

function requirePerson(actor: Actor) {
  if (actor.type !== "user") throw forbidden("Only a person can manage programs.");
}
