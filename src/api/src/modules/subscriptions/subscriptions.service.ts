import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import SQLiteService from "../../../../shared/database/SQLiteService.js";
import { ApiRuntimeService } from "../../runtime/api-runtime.service.js";

@Injectable()
export class SubscriptionsService {
  constructor(
    @Inject(ApiRuntimeService)
    private readonly runtime: ApiRuntimeService,
  ) {}

  async listAll() {
    const rows = SQLiteService.all(
      `SELECT id
       FROM subscriptions
       ORDER BY created_at DESC, id ASC`,
    );

    return Promise.all(
      rows.map(async (row) =>
        this.runtime.getContext().subscriptionManager.getSubscription(row.id),
      ),
    );
  }

  async listForUser(userId: string) {
    return this.runtime.getContext().subscriptionManager.getUserSubscriptions(userId);
  }

  async getById(subscriptionId: string) {
    const subscription =
      await this.runtime.getContext().subscriptionManager.getSubscription(
        subscriptionId,
      );
    if (!subscription) {
      throw new NotFoundException("Subscription not found.");
    }

    return subscription;
  }

  async create(options: {
    ownerUserId: string;
    guildId: string;
    maxBots: number;
    startsAt: string;
    endsAt: string;
    prefix?: string;
    actorUserId: string | null;
  }) {
    return this.runtime.getContext().subscriptionService.createManagedSubscription({
      ownerUserId: options.ownerUserId,
      guildId: options.guildId,
      maxBots: options.maxBots,
      startsAt: options.startsAt,
      endsAt: options.endsAt,
      prefix: options.prefix || "",
      actorUserId: options.actorUserId,
    });
  }

  async update(
    subscriptionId: string,
    patch: {
      prefix?: string;
      maxBots?: number;
      ownerUserId?: string;
    },
    actorUserId: string | null,
  ) {
    const context = this.runtime.getContext();
    if (patch.prefix !== undefined) {
      await context.subscriptionManager.updateSubscriptionPrefix(
        subscriptionId,
        patch.prefix,
      );
    }
    if (patch.maxBots !== undefined) {
      await context.subscriptionService.setManagedMaxBots({
        subscriptionId,
        maxBots: patch.maxBots,
      });
    }
    if (patch.ownerUserId !== undefined) {
      await context.subscriptionService.transferManagedOwnership({
        subscriptionId,
        newOwnerUserId: patch.ownerUserId,
        actorUserId,
      });
    }

    return this.getById(subscriptionId);
  }

  async delete(subscriptionId: string, actorUserId: string | null) {
    return this.runtime.getContext().subscriptionService.deleteManagedSubscription({
      subscriptionId,
      actorUserId,
    });
  }

  async extend(subscriptionId: string, duration: string) {
    return this.runtime.getContext().subscriptionService.extendManagedSubscription({
      subscriptionId,
      duration,
    });
  }

  async reduce(subscriptionId: string, duration: string) {
    return this.runtime.getContext().subscriptionService.reduceManagedSubscription({
      subscriptionId,
      duration,
    });
  }

  async freeze(subscriptionId: string) {
    return this.runtime.getContext().subscriptionService.freezeManagedSubscription({
      subscriptionId,
    });
  }

  async unfreeze(subscriptionId: string) {
    return this.runtime.getContext().subscriptionService.unfreezeManagedSubscription({
      subscriptionId,
    });
  }

  async cancel(subscriptionId: string) {
    return this.runtime.getContext().subscriptionService.cancelManagedSubscription({
      subscriptionId,
    });
  }

  async restore(subscriptionId: string, duration: string | null) {
    return this.runtime.getContext().subscriptionService.restoreManagedSubscription({
      subscriptionId,
      duration,
    });
  }

  async addAdmin(
    subscriptionId: string,
    userId: string,
    actorUserId: string | null,
  ) {
    return this.runtime.getContext().subscriptionService.addManagedAdmin({
      subscriptionId,
      userId,
      actorUserId,
    });
  }

  async removeAdmin(
    subscriptionId: string,
    userId: string,
    actorUserId: string | null,
  ) {
    return this.runtime.getContext().subscriptionService.removeManagedAdmin({
      subscriptionId,
      userId,
      actorUserId,
    });
  }
}
