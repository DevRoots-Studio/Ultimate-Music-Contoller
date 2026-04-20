import logger from "../../shared/utils/logger.js";

export class ProfileService {
  constructor(mainController) {
    this.mainController = mainController;
  }

  async initialize() {
    logger.info("Initializing Profile Service...", "ProfileService");
    logger.success("Profile Service initialized", "ProfileService");
  }

  async patchProfile(botId, profilePatch = {}) {
    return this.mainController.botProfileManager.updateBotProfile(
      botId,
      profilePatch,
    );
  }

  async clearProfileFields(botId, fields = []) {
    if (!Array.isArray(fields) || fields.length === 0) {
      return this.mainController.botProfileManager.getBotProfile(botId);
    }

    const clearPatch = Object.fromEntries(fields.map((field) => [field, null]));
    return this.patchProfile(botId, clearPatch);
  }

  async inspectManagedProfile(botId) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!subscription) {
      throw new Error("Bot subscription not found.");
    }

    return {
      botId,
      subscription,
      profile: await this.mainController.botProfileManager.getBotProfile(botId),
    };
  }

  async updateManagedProfile({ botId, patch, actorUserId }) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!subscription) {
      throw new Error("Bot subscription not found.");
    }

    const normalizedPatch = Object.fromEntries(
      Object.entries(patch || {}).filter(([, value]) => value !== undefined),
    );
    if (Object.keys(normalizedPatch).length === 0) {
      throw new Error("Provide at least one profile field to update.");
    }

    const profile = await this.patchProfile(botId, normalizedPatch);
    await this._audit("System Profile Updated", actorUserId, {
      botId,
      subscriptionId: subscription.id,
      fields: Object.keys(normalizedPatch),
    });

    return {
      botId,
      subscription,
      profile,
    };
  }

  async clearManagedProfileFields({ botId, fields, actorUserId }) {
    const subscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!subscription) {
      throw new Error("Bot subscription not found.");
    }

    const normalizedFields = [...new Set((fields || []).filter(Boolean))];
    if (normalizedFields.length === 0) {
      throw new Error("Provide at least one profile field to clear.");
    }

    const profile = await this.clearProfileFields(botId, normalizedFields);
    await this._audit("System Profile Fields Cleared", actorUserId, {
      botId,
      subscriptionId: subscription.id,
      fields: normalizedFields,
    });

    return {
      botId,
      subscription,
      profile,
    };
  }

  async _audit(action, actorUserId, details) {
    await this.mainController.auditManager?.log({
      category: "high",
      action,
      userId: actorUserId,
      details,
    });
  }
}

export default ProfileService;
