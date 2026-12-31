import { Controller, Get, HttpCode, Inject, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { forbidden } from "@umc/core/utils/errors.js";
import { formatDuration } from "@umc/core/utils/helpers.js";
import { z } from "zod";
import type { Changed, CodeOffer, RedeemedCode } from "../contract.js";
import { type Actor, Allow, CurrentActor } from "../http/access.js";
import { discordId, Input } from "../http/input.js";
import { CORE, type Core } from "../tokens.js";
import { changed } from "../views.js";

const code = z.string().trim().min(4, "Enter the code.").max(64);
const check = z.strictObject({ code });
const redemption = z.union([
  z.strictObject({ code, subscriptionId: z.string().max(60) }),
  z.strictObject({ code, guildId: discordId }),
]);

/** Nobody types more codes than this in a minute, but a program that guesses does. */
@Throttle({ default: { limit: 15, ttl: 60_000 } })
@Allow("person")
@Controller("redeem")
export class RedeemController {
  constructor(@Inject(CORE) private readonly core: Core) {}

  @HttpCode(200)
  @Post("check")
  check(@CurrentActor() actor: Actor, @Input(check) input: z.infer<typeof check>): CodeOffer {
    const license = this.core.licenses.check(input.code, actor.id);
    return {
      code: license.code,
      durationText: formatDuration(license.duration),
      bots: license.maxBotsPerUse,
    };
  }

  /** Starts a new subscription for a server, or gives the time to one the person manages. */
  @Post()
  async redeem(
    @CurrentActor() actor: Actor,
    @Input(redemption) input: z.infer<typeof redemption>,
  ): Promise<Changed> {
    if (actor.type !== "user") throw forbidden("Programs can't redeem codes.");
    if ("subscriptionId" in input) {
      const { subscriptionId } = input;
      this.core.access.require(actor.id, "admin", { subscriptionId });
      const { failed } = await this.core.licenses.redeemInto({ ...input, by: actor.by });
      return changed(this.core, subscriptionId, actor, failed);
    }
    const { subscription, failed } = await this.core.licenses.redeemNew({
      ...{ code: input.code, guildId: input.guildId, ownerId: actor.id, by: actor.by },
    });
    return changed(this.core, subscription.id, actor, failed);
  }

  @Get("history")
  history(@CurrentActor() actor: Actor): RedeemedCode[] {
    return this.core.licenses
      .history(actor.id, 50)
      .map(
        (use: { code: string; duration: string; subscriptionId: string; createdAt: string }) => ({
          code: use.code,
          subscriptionId: use.subscriptionId,
          durationText: formatDuration(use.duration),
          createdAt: use.createdAt,
        }),
      );
  }
}
