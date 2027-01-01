import { Controller, Inject, type OnApplicationShutdown, Get, Req, Res } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { tooMany } from "../http/limits.js";
import type { Request, Response } from "express";
import type { LiveEvent } from "../contract.js";
import { type Actor, Allow, CurrentActor } from "../http/access.js";
import { CORE, type Core } from "../tokens.js";

const PING_MS = 25_000;
/** Many changes at once, such as a loaded playlist, become one message. */
const COLLECT_MS = 250;
const PER_PERSON = 10;

interface Listener {
  userId: string;
  response: Response;
  waiting: Map<string, LiveEvent>;
}

/**
 * Tells open dashboards that something changed (server-sent events). A message only has IDs. The
 * page asks for the data again, so there is one place that decides what someone may see.
 */
@SkipThrottle()
@Controller("events")
export class EventsController implements OnApplicationShutdown {
  private readonly listeners = new Set<Listener>();
  private readonly handlers: [string, (data: never) => void][];
  private readonly timers: NodeJS.Timeout[];

  constructor(@Inject(CORE) private readonly core: Core) {
    this.handlers = [
      ["fleet", ({ botId }: { botId: string }) => this.publish({ type: "bot", botId })],
      ["player", ({ botId }: { botId: string }) => this.publish({ type: "player", botId })],
      [
        "audit",
        (entry: { botId?: string; details?: { subscriptionId?: string } }) =>
          this.publish({
            type: "change",
            ...(entry.botId ? { botId: entry.botId } : {}),
            ...(entry.details?.subscriptionId
              ? { subscriptionId: entry.details.subscriptionId }
              : {}),
          }),
      ],
    ];
    for (const [name, handler] of this.handlers) core.events.on(name, handler as never);
    this.timers = [
      setInterval(() => this.flush(), COLLECT_MS),
      setInterval(() => this.ping(), PING_MS),
    ];
    for (const timer of this.timers) timer.unref();
  }

  @Allow("person")
  @Get()
  listen(@CurrentActor() actor: Actor, @Req() request: Request, @Res() response: Response) {
    const open = [...this.listeners].filter((entry) => entry.userId === actor.id);
    if (open.length >= PER_PERSON) throw tooMany();
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    });
    response.write("retry: 5000\n\n");
    const listener: Listener = { userId: actor.id, response, waiting: new Map() };
    this.listeners.add(listener);
    request.on("close", () => this.listeners.delete(listener));
  }

  onApplicationShutdown() {
    for (const [name, handler] of this.handlers) this.core.events.off(name, handler as never);
    for (const timer of this.timers) clearInterval(timer);
    for (const { response } of this.listeners) response.end();
    this.listeners.clear();
  }

  private publish(event: LiveEvent) {
    const allowed = new Map<string, boolean>();
    for (const { userId, waiting } of this.listeners) {
      if (!allowed.has(userId)) allowed.set(userId, this.maySee(userId, event));
      if (allowed.get(userId)) waiting.set(JSON.stringify(event), event);
    }
  }

  private maySee(userId: string, { botId, subscriptionId }: LiveEvent) {
    const { access, subscriptions } = this.core;
    if (access.isSystemOwner(userId)) return true;
    const subscription = subscriptionId
      ? subscriptions.find(subscriptionId)
      : botId && subscriptions.repository.findByBotId(botId);
    return Boolean(subscription) && access.levelOf(userId, subscription) !== "none";
  }

  private flush() {
    for (const { response, waiting } of this.listeners) {
      if (waiting.size === 0) continue;
      response.write([...waiting.keys()].map((data) => `data: ${data}\n\n`).join(""));
      waiting.clear();
    }
  }

  /** Keeps proxies from closing a quiet connection. */
  private ping() {
    for (const { response } of this.listeners) response.write(": ping\n\n");
  }
}
