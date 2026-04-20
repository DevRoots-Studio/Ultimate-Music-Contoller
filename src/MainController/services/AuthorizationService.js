import { MessageFlags } from "discord.js";
import logger from "../../shared/utils/logger.js";

export const CAPABILITIES = Object.freeze({
  SYSTEM_SUBSCRIPTION_MANAGE: "system.subscription.manage",
  SYSTEM_TOKEN_MANAGE: "system.token.manage",
  SYSTEM_BOT_MANAGE: "system.bot.manage",
  SYSTEM_PROFILE_MANAGE: "system.profile.manage",
  SYSTEM_LICENSE_MANAGE: "system.license.manage",
  SYSTEM_AUDIT_READ: "system.audit.read",
  SYSTEM_NOTIFICATIONS_MANAGE: "system.notifications.manage",
  SYSTEM_RESET_EXECUTE: "system.reset.execute",
  SYSTEM_SETTINGS_MANAGE: "system.settings.manage",
  SUBSCRIPTION_MANAGE: "subscription.manage",
  SUBSCRIPTION_PROFILE_MANAGE: "subscription.profile.manage",
  SUBSCRIPTION_BOT_OPERATE: "subscription.bot.operate",
});

const SYSTEM_CAPABILITY_SET = new Set([
  CAPABILITIES.SYSTEM_SUBSCRIPTION_MANAGE,
  CAPABILITIES.SYSTEM_TOKEN_MANAGE,
  CAPABILITIES.SYSTEM_BOT_MANAGE,
  CAPABILITIES.SYSTEM_PROFILE_MANAGE,
  CAPABILITIES.SYSTEM_LICENSE_MANAGE,
  CAPABILITIES.SYSTEM_AUDIT_READ,
  CAPABILITIES.SYSTEM_NOTIFICATIONS_MANAGE,
  CAPABILITIES.SYSTEM_RESET_EXECUTE,
  CAPABILITIES.SYSTEM_SETTINGS_MANAGE,
]);

const SUBSCRIPTION_OWNER_CAPABILITIES = new Set([
  CAPABILITIES.SUBSCRIPTION_MANAGE,
  CAPABILITIES.SUBSCRIPTION_PROFILE_MANAGE,
  CAPABILITIES.SUBSCRIPTION_BOT_OPERATE,
]);

const SUBSCRIPTION_ADMIN_CAPABILITIES = new Set([
  CAPABILITIES.SUBSCRIPTION_MANAGE,
  CAPABILITIES.SUBSCRIPTION_PROFILE_MANAGE,
  CAPABILITIES.SUBSCRIPTION_BOT_OPERATE,
]);

class AuthorizationService {
  constructor(mainController) {
    this.mainController = mainController;
  }

  async initialize() {
    logger.info(
      "Initializing Authorization Service...",
      "AuthorizationService",
    );
    logger.success(
      "Authorization Service initialized",
      "AuthorizationService",
    );
  }

  async resolveInteractionActor(interaction, scope = {}) {
    return this.resolveActorContext({
      userId: interaction?.user?.id,
      subscriptionId: scope.subscriptionId || null,
      botId: scope.botId || null,
    });
  }

  async resolveActorContext({
    userId,
    subscriptionId = null,
    botId = null,
  } = {}) {
    const normalizedUserId = String(userId || "").trim();
    const ownerIds = new Set(
      this.mainController.systemSettingsRepository
        .getStringArray("system.owner_ids", [])
        .map((id) => String(id)),
    );
    const isSystemOwner = ownerIds.has(normalizedUserId);
    const capabilities = new Set();
    let subscription = null;
    let subscriptionRole = null;

    if (isSystemOwner) {
      this._mergeCapabilities(capabilities, SYSTEM_CAPABILITY_SET);
      this._mergeCapabilities(capabilities, SUBSCRIPTION_OWNER_CAPABILITIES);
    }

    if (subscriptionId || botId) {
      subscription = await this.mainController.subscriptionManager.getSubscription(
        subscriptionId || botId,
      );

      if (subscription) {
        const ownerId = String(
          subscription.owner_id || subscription.ownerId || "",
        );

        if (ownerId === normalizedUserId) {
          subscriptionRole = "owner";
          this._mergeCapabilities(
            capabilities,
            SUBSCRIPTION_OWNER_CAPABILITIES,
          );
        } else if (
          await this.mainController.subscriptionManager.isOwnerOrAdmin(
            subscription.id,
            normalizedUserId,
          )
        ) {
          subscriptionRole = "admin";
          this._mergeCapabilities(
            capabilities,
            SUBSCRIPTION_ADMIN_CAPABILITIES,
          );
        }
      }
    }

    return {
      userId: normalizedUserId,
      isSystemOwner,
      subscription,
      subscriptionRole,
      capabilities: Array.from(capabilities),
      capabilitySet: capabilities,
    };
  }

  hasCapability(actor, capability) {
    if (!actor) {
      return false;
    }

    if (actor.capabilitySet instanceof Set) {
      return actor.capabilitySet.has(capability);
    }

    return Array.isArray(actor.capabilities)
      ? actor.capabilities.includes(capability)
      : false;
  }

  isSubscriptionOwner(actor) {
    return Boolean(actor?.isSystemOwner || actor?.subscriptionRole === "owner");
  }

  async requireSystemCapability(
    interaction,
    capability,
    message = "❌ You do not have permission to use this command.",
  ) {
    const actor = await this.resolveInteractionActor(interaction);
    if (!this.hasCapability(actor, capability)) {
      await this._denyInteraction(interaction, message);
      return null;
    }

    return actor;
  }

  async requireSubscriptionCapability(
    interaction,
    capability,
    {
      subscriptionId = null,
      botId = null,
      requireOwner = false,
      denyMessage = "❌ You do not have permission to manage this subscription.",
    } = {},
  ) {
    const actor = await this.resolveInteractionActor(interaction, {
      subscriptionId,
      botId,
    });

    if (!actor.subscription) {
      return actor;
    }

    const allowed = requireOwner
      ? this.isSubscriptionOwner(actor)
      : this.hasCapability(actor, capability);

    if (!allowed) {
      await this._denyInteraction(interaction, denyMessage);
      return null;
    }

    return actor;
  }

  async _denyInteraction(interaction, message) {
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(message);
      return;
    }

    await interaction.reply({
      content: message,
      flags: MessageFlags.Ephemeral,
    });
  }

  _mergeCapabilities(target, source) {
    for (const capability of source) {
      target.add(capability);
    }
  }
}

export default AuthorizationService;
