import { Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post } from "@nestjs/common";
import { z } from "zod";
import type { Changed, Subscription, SubscriptionDetails } from "../contract.js";
import { type Actor, Allow, Area, CurrentActor } from "../http/access.js";
import { discordId, duration, Input, page, Search } from "../http/input.js";
import { CORE, type Core } from "../tokens.js";
import { changed, subscriptionDetails, subscriptionView } from "../views.js";

const PAGE = 25;
const bots = z.coerce.number().int().min(1).max(100);
const time = z.strictObject({ duration });

const listQuery = z.strictObject({
  search: z.string().trim().max(60).optional(),
  status: z.enum(["active", "frozen", "expired", "cancelled"]).optional(),
  page,
});
const creation = z.strictObject({ ownerId: discordId, guildId: discordId, duration, bots });
const restoration = z.strictObject({ duration: duration.nullish() });
const amount = z.strictObject({ amount: bots });
const person = z.strictObject({ userId: discordId });
const settings = z.strictObject({ prefix: z.string().trim().max(5) });

@Area("subscriptions")
@Controller("subscriptions")
export class SubscriptionsController {
  constructor(@Inject(CORE) private readonly core: Core) {}

  /** The person's own subscriptions, and those they are an admin of. */
  @Allow("person")
  @Get("mine")
  mine(@CurrentActor() actor: Actor): Subscription[] {
    return this.core.subscriptions
      .listForUser(actor.id)
      .map((entry: unknown) => subscriptionView(this.core, entry, actor));
  }

  @Allow("system")
  @Get()
  list(
    @CurrentActor() actor: Actor,
    @Search(listQuery) { search, status, page }: z.infer<typeof listQuery>,
  ): { items: Subscription[]; hasMore: boolean } {
    const found: unknown[] = this.core.subscriptions.list({
      search: search || null,
      status: status ?? null,
      limit: PAGE + 1,
      offset: page * PAGE,
    });
    return {
      items: found.slice(0, PAGE).map((entry) => subscriptionView(this.core, entry, actor)),
      hasMore: found.length > PAGE,
    };
  }

  @Allow("system")
  @Post()
  async create(
    @CurrentActor() actor: Actor,
    @Input(creation) { bots: maxBots, ...input }: z.infer<typeof creation>,
  ): Promise<Changed> {
    const { subscription, failed } = await this.core.subscriptions.create({
      ...input,
      maxBots,
      by: actor.by,
    });
    return changed(this.core, subscription.id, actor, failed);
  }

  @Allow("admin")
  @Get(":subscriptionId")
  get(
    @CurrentActor() actor: Actor,
    @Param("subscriptionId") id: string,
  ): Promise<SubscriptionDetails> {
    return subscriptionDetails(this.core, id, actor);
  }

  @Allow("owner")
  @Patch(":subscriptionId")
  async update(
    @CurrentActor() actor: Actor,
    @Param("subscriptionId") id: string,
    @Input(settings) { prefix }: z.infer<typeof settings>,
  ): Promise<Changed> {
    this.core.subscriptions.setPrefix(id, prefix, { by: actor.by });
    return changed(this.core, id, actor);
  }

  @Allow("admin")
  @HttpCode(200)
  @Post(":subscriptionId/start")
  start(@CurrentActor() actor: Actor, @Param("subscriptionId") id: string) {
    return this.all(actor, id, "start");
  }

  @Allow("admin")
  @HttpCode(200)
  @Post(":subscriptionId/stop")
  stop(@CurrentActor() actor: Actor, @Param("subscriptionId") id: string) {
    return this.all(actor, id, "stop");
  }

  @Allow("admin")
  @HttpCode(200)
  @Post(":subscriptionId/restart")
  restart(@CurrentActor() actor: Actor, @Param("subscriptionId") id: string) {
    return this.all(actor, id, "restart");
  }

  @Allow("owner")
  @HttpCode(200)
  @Post(":subscriptionId/freeze")
  freeze(@CurrentActor() actor: Actor, @Param("subscriptionId") id: string) {
    const force = actor.type === "service" || this.core.access.isSystemOwner(actor.id);
    return this.apply(actor, id, this.core.subscriptions.freeze(id, { by: actor.by, force }));
  }

  @Allow("owner")
  @HttpCode(200)
  @Post(":subscriptionId/unfreeze")
  unfreeze(@CurrentActor() actor: Actor, @Param("subscriptionId") id: string) {
    return this.apply(actor, id, this.core.subscriptions.unfreeze(id, { by: actor.by }));
  }

  /** The answer doesn't have the subscription, because the person may no longer see it. */
  @Allow("owner")
  @HttpCode(204)
  @Post(":subscriptionId/transfer")
  transfer(
    @CurrentActor() actor: Actor,
    @Param("subscriptionId") id: string,
    @Input(person) { userId }: z.infer<typeof person>,
  ) {
    this.core.subscriptions.transfer(id, userId, { by: actor.by });
  }

  @Allow("owner")
  @Post(":subscriptionId/admins")
  addAdmin(
    @CurrentActor() actor: Actor,
    @Param("subscriptionId") id: string,
    @Input(person) { userId }: z.infer<typeof person>,
  ) {
    this.core.subscriptions.addAdmin(id, userId, { by: actor.by });
    return changed(this.core, id, actor);
  }

  @Allow("owner")
  @Delete(":subscriptionId/admins/:userId")
  removeAdmin(
    @CurrentActor() actor: Actor,
    @Param("subscriptionId") id: string,
    @Param("userId") userId: string,
  ) {
    this.core.subscriptions.removeAdmin(id, userId, { by: actor.by });
    return changed(this.core, id, actor);
  }

  // What is worth money, for system owners.

  @Allow("system")
  @HttpCode(200)
  @Post(":subscriptionId/extend")
  extend(
    @CurrentActor() actor: Actor,
    @Param("subscriptionId") id: string,
    @Input(time) input: z.infer<typeof time>,
  ) {
    const work = this.core.subscriptions.extend(id, input.duration, { by: actor.by });
    return this.apply(actor, id, work);
  }

  @Allow("system")
  @HttpCode(200)
  @Post(":subscriptionId/reduce")
  reduce(
    @CurrentActor() actor: Actor,
    @Param("subscriptionId") id: string,
    @Input(time) input: z.infer<typeof time>,
  ) {
    const work = this.core.subscriptions.reduce(id, input.duration, { by: actor.by });
    return this.apply(actor, id, work);
  }

  @Allow("system")
  @HttpCode(200)
  @Post(":subscriptionId/cancel")
  cancel(@CurrentActor() actor: Actor, @Param("subscriptionId") id: string) {
    return this.apply(actor, id, this.core.subscriptions.cancel(id, { by: actor.by }));
  }

  @Allow("system")
  @HttpCode(200)
  @Post(":subscriptionId/restore")
  restore(
    @CurrentActor() actor: Actor,
    @Param("subscriptionId") id: string,
    @Input(restoration) input: z.infer<typeof restoration>,
  ) {
    const work = this.core.subscriptions.restore(id, {
      duration: input.duration ?? null,
      by: actor.by,
    });
    return this.apply(actor, id, work);
  }

  @Allow("system")
  @HttpCode(200)
  @Post(":subscriptionId/limit")
  limit(
    @CurrentActor() actor: Actor,
    @Param("subscriptionId") id: string,
    @Input(amount) input: z.infer<typeof amount>,
  ) {
    this.core.subscriptions.setMaxBots(id, input.amount, { by: actor.by });
    return changed(this.core, id, actor);
  }

  /** Adds bots from the stock. */
  @Allow("system")
  @Post(":subscriptionId/bots")
  provision(
    @CurrentActor() actor: Actor,
    @Param("subscriptionId") id: string,
    @Input(amount) input: z.infer<typeof amount>,
  ) {
    return this.apply(actor, id, this.core.bots.provision(id, input.amount, { by: actor.by }));
  }

  @Allow("system")
  @HttpCode(204)
  @Delete(":subscriptionId")
  async remove(@CurrentActor() actor: Actor, @Param("subscriptionId") id: string) {
    await this.core.subscriptions.remove(id, { by: actor.by });
  }

  private async apply(
    actor: Actor,
    id: string,
    work: Promise<{ failed: Changed["failed"] }>,
  ): Promise<Changed> {
    const { failed } = await work;
    return changed(this.core, id, actor, failed);
  }

  private all(actor: Actor, id: string, action: "start" | "stop" | "restart") {
    return this.apply(actor, id, this.core.bots.forAll(id, action, { by: actor.by }));
  }
}
