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
}

export default ProfileService;
