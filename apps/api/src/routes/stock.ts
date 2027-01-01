import { Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put } from "@nestjs/common";
import { calculateEndDate } from "@umc/core/utils/helpers.js";
import { z } from "zod";
import type { License, LicenseUse, Stock, Token } from "../contract.js";
import { type Actor, Allow, Area, CurrentActor } from "../http/access.js";
import { duration, Input } from "../http/input.js";
import { CORE, type Core } from "../tokens.js";
import { licenseView, tokenView } from "../views.js";

const secrets = z.strictObject({ tokens: z.string().min(1).max(20_000) });
const secret = z.strictObject({ token: z.string().min(1).max(200) });
const state = z.strictObject({ enabled: z.boolean() });
const creation = z.strictObject({
  duration,
  bots: z.coerce.number().int().min(1).max(100),
  uses: z.coerce.number().int().min(1).max(10_000).default(1),
  validFor: duration.nullish(),
  note: z.string().trim().max(200).nullish(),
});

/** The Discord accounts for the bots. A secret goes in and never comes out again. */
@Allow("system")
@Area("tokens")
@Controller("tokens")
export class TokensController {
  constructor(@Inject(CORE) private readonly core: Core) {}

  @Get()
  async list(): Promise<{ stock: Stock; items: Token[] }> {
    const tokens: unknown[] = this.core.tokens.list();
    const items = await Promise.all(tokens.map((token) => tokenView(this.core, token)));
    return { stock: this.core.tokens.stock(), items };
  }

  @Post()
  async add(@CurrentActor() actor: Actor, @Input(secrets) input: z.infer<typeof secrets>) {
    const results = (await this.core.tokens.addMany(input.tokens, { by: actor.by })) as (
      | { ok: true; identity: { name: string }; renewed: boolean; warnings: string[] }
      | { ok: false; position: number; message: string }
    )[];
    return {
      added: results.flatMap((result) =>
        result.ok
          ? [{ name: result.identity.name, renewed: result.renewed, warnings: result.warnings }]
          : [],
      ),
      refused: results.flatMap((result) =>
        result.ok ? [] : [{ position: result.position, message: result.message }],
      ),
    };
  }

  /** Asks Discord whether the tokens still work. */
  @HttpCode(200)
  @Post("check")
  check(@CurrentActor() actor: Actor) {
    return this.core.tokens.checkAll({ by: actor.by });
  }

  @Put(":clientId/secret")
  async renew(
    @CurrentActor() actor: Actor,
    @Param("clientId") id: string,
    @Input(secret) input: z.infer<typeof secret>,
  ): Promise<Token> {
    await this.core.tokens.replaceSecret(id, input.token, { by: actor.by });
    return tokenView(this.core, this.core.tokens.get(id));
  }

  @Patch(":clientId")
  async setState(
    @CurrentActor() actor: Actor,
    @Param("clientId") id: string,
    @Input(state) { enabled }: z.infer<typeof state>,
  ): Promise<Token> {
    await this.core.tokens.setState(id, enabled ? "available" : "disabled", { by: actor.by });
    return tokenView(this.core, this.core.tokens.get(id));
  }

  @HttpCode(204)
  @Delete(":clientId")
  remove(@CurrentActor() actor: Actor, @Param("clientId") id: string) {
    this.core.tokens.remove(id, { by: actor.by });
  }
}

@Allow("system")
@Area("licenses")
@Controller("licenses")
export class LicensesController {
  constructor(@Inject(CORE) private readonly core: Core) {}

  @Get()
  list(): License[] {
    return this.core.licenses.list().map(licenseView);
  }

  @Post()
  create(@CurrentActor() actor: Actor, @Input(creation) input: z.infer<typeof creation>): License {
    const license = this.core.licenses.create({
      duration: input.duration,
      maxUses: input.uses,
      maxBotsPerUse: input.bots,
      note: input.note ?? null,
      expiresAt: input.validFor ? calculateEndDate(input.validFor) : null,
      by: actor.by,
    });
    return licenseView(license);
  }

  @Get(":code/usage")
  usage(@Param("code") code: string): LicenseUse[] {
    return this.core.licenses
      .usage(code, 100)
      .map(
        ({ id, redeemedBy, beneficiaryId, subscriptionId, operation, createdAt }: LicenseUse) => ({
          ...{ id, redeemedBy, beneficiaryId, subscriptionId, operation, createdAt },
        }),
      );
  }

  @HttpCode(200)
  @Post(":code/disable")
  disable(@CurrentActor() actor: Actor, @Param("code") code: string): License {
    return licenseView(this.core.licenses.disable(code, { by: actor.by }));
  }

  @HttpCode(204)
  @Delete(":code")
  remove(@CurrentActor() actor: Actor, @Param("code") code: string) {
    this.core.licenses.remove(code, { by: actor.by });
  }
}
