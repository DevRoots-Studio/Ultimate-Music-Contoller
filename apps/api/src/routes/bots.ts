import { Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put } from "@nestjs/common";
import { ACTIVITY_TYPES } from "@umc/core/services/BotService.js";
import { z } from "zod";
import type { Bot, PlayerState } from "../contract.js";
import { type Actor, Allow, Area, CurrentActor } from "../http/access.js";
import { Input } from "../http/input.js";
import { CORE, type Core } from "../tokens.js";
import { botView } from "../views.js";

const text = (max: number) => z.string().trim().max(max).nullable().optional();
const profile = z.strictObject({
  name: text(32),
  avatarUrl: text(2_000),
  bannerUrl: text(2_000),
  statusText: z.enum(["ONLINE", "IDLE", "DND", "INVISIBLE"]).nullable().optional(),
  activityType: z
    .enum(ACTIVITY_TYPES as [string, ...string[]])
    .nullable()
    .optional(),
  activity: text(128),
  permChannelId: text(20),
  controlPanelImageUrl: text(2_000),
});
const copy = z.strictObject({
  fields: z.array(z.enum(Object.keys(profile.shape) as [string, ...string[]])).min(1),
});
const command = z.strictObject({
  action: z.string().max(20),
  value: z.union([z.string().max(100), z.number(), z.boolean()]).optional(),
  to: z.number().int().optional(),
  query: z.string().max(500).optional(),
  channelId: z.string().max(20).optional(),
});
const target = z.strictObject({ subscriptionId: z.string().trim().min(1).max(60) });
const account = z.strictObject({ clientId: z.string().max(20) });

@Area("bots")
@Controller("bots/:botId")
export class BotsController {
  constructor(@Inject(CORE) private readonly core: Core) {}

  @Allow("admin")
  @Get()
  get(@Param("botId") id: string): Promise<Bot> {
    return botView(this.core, id);
  }

  @Allow("admin")
  @HttpCode(200)
  @Post("start")
  async start(@CurrentActor() actor: Actor, @Param("botId") id: string): Promise<Bot> {
    await this.core.bots.start(id, { by: actor.by });
    return botView(this.core, id);
  }

  @Allow("admin")
  @HttpCode(200)
  @Post("stop")
  async stop(@CurrentActor() actor: Actor, @Param("botId") id: string): Promise<Bot> {
    await this.core.bots.stop(id, { by: actor.by });
    return botView(this.core, id);
  }

  @Allow("admin")
  @HttpCode(200)
  @Post("restart")
  async restart(@CurrentActor() actor: Actor, @Param("botId") id: string): Promise<Bot> {
    await this.core.bots.restart(id, { by: actor.by });
    return botView(this.core, id);
  }

  /** `warnings` says what Discord didn't accept. */
  @Allow("admin")
  @Patch("profile")
  async updateProfile(
    @CurrentActor() actor: Actor,
    @Param("botId") id: string,
    @Input(profile) fields: z.infer<typeof profile>,
  ): Promise<{ bot: Bot; warnings: string[] }> {
    const { warnings } = await this.core.bots.updateProfile(id, fields, { by: actor.by });
    return { bot: await botView(this.core, id), warnings };
  }

  /** Gives the other bots of the subscription the same look. */
  @Allow("admin")
  @HttpCode(200)
  @Post("profile/copy")
  async copyProfile(
    @CurrentActor() actor: Actor,
    @Param("botId") id: string,
    @Input(copy) { fields }: z.infer<typeof copy>,
  ): Promise<{ updated: number; warnings: string[] }> {
    return this.core.bots.copyProfile(id, fields, { by: actor.by });
  }

  /** Null while the bot is offline. */
  @Allow("admin")
  @Get("player")
  player(@Param("botId") id: string): { player: PlayerState | null } {
    return { player: this.core.bots.remote(id) as PlayerState | null };
  }

  @Allow("admin")
  @HttpCode(200)
  @Post("player")
  async control(
    @CurrentActor() actor: Actor,
    @Param("botId") id: string,
    @Input(command) input: z.infer<typeof command>,
  ): Promise<{ player: PlayerState }> {
    const player = await this.core.bots.control(id, input, { by: actor.by });
    return { player: player as unknown as PlayerState };
  }

  @Allow("system")
  @HttpCode(200)
  @Post("move")
  async move(
    @CurrentActor() actor: Actor,
    @Param("botId") id: string,
    @Input(target) { subscriptionId }: z.infer<typeof target>,
  ) {
    const { bot, failed } = await this.core.bots.move(id, subscriptionId, { by: actor.by });
    return { bot: await botView(this.core, bot.botId), failed };
  }

  /** Another Discord account takes the place of this bot. */
  @Allow("system")
  @Put("account")
  async replaceAccount(
    @CurrentActor() actor: Actor,
    @Param("botId") id: string,
    @Input(account) { clientId }: z.infer<typeof account>,
  ) {
    const { recordId } = this.core.bots.get(id);
    const { failed } = await this.core.bots.replaceAccount(id, clientId, { by: actor.by });
    const { botId } = this.core.bots.get(recordId);
    return { bot: await botView(this.core, botId), failed };
  }

  @Allow("system")
  @HttpCode(204)
  @Delete()
  async remove(@CurrentActor() actor: Actor, @Param("botId") id: string) {
    await this.core.bots.remove(id, { by: actor.by });
  }
}
