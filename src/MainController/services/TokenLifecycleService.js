import TokenRepository from "../../shared/database/repositories/TokenRepository.js";
import logger from "../../shared/utils/logger.js";

class TokenLifecycleService {
  constructor(mainController) {
    this.mainController = mainController;
    this.tokenRepository = new TokenRepository();
  }

  async initialize() {
    logger.info(
      "Initializing Token Lifecycle Service...",
      "TokenLifecycleService",
    );
    logger.success(
      "Token Lifecycle Service initialized",
      "TokenLifecycleService",
    );
  }

  async inspectToken(tokenSelector) {
    const token = this.tokenRepository.findDetailedBySelector(tokenSelector);
    if (!token) {
      throw new Error("Token not found.");
    }

    return token;
  }

  async addValidatedTokenToPool({ clientId, token, notes, actorUserId }) {
    await this.mainController.tokenManager.addTokenToStock(
      clientId,
      token,
      actorUserId,
      notes,
    );

    return this.tokenRepository.findByClientId(clientId);
  }

  async replaceValidatedTokenSecret({
    clientId,
    token,
    actorUserId,
    restartAssignedBot = false,
    source = "system_token_replace",
  }) {
    const existing = this.tokenRepository.findByClientId(clientId);
    if (!existing) {
      throw new Error(`Token ${clientId} was not found in stock.`);
    }

    const updated = await this.mainController.tokenManager.replaceStockToken(
      clientId,
      token,
      actorUserId,
    );
    const affectedBotId =
      updated?.used_by_bot_id || existing.used_by_bot_id || null;

    if (restartAssignedBot && affectedBotId) {
      await this._restartAffectedBots([affectedBotId], actorUserId, source);
    }

    return this.tokenRepository.findDetailedBySelector(
      updated?.id || existing.id,
    );
  }

  async removeToken({ tokenSelector, actorUserId }) {
    const token = await this.inspectToken(tokenSelector);
    if (token.used_by_bot_id) {
      throw new Error(
        `Token ${token.client_id} is currently assigned to bot ${token.used_by_bot_id}.`,
      );
    }

    this.tokenRepository.deleteBySelector(tokenSelector);
    await this._audit("Token Removed", actorUserId, {
      tokenId: token.id,
      clientId: token.client_id,
    });
    return token;
  }

  async setTokenState({ tokenSelector, state, actorUserId }) {
    const token = await this.inspectToken(tokenSelector);
    const updated = await this.mainController.tokenManager.setTokenState(
      token.client_id,
      state,
      actorUserId,
    );
    return this.tokenRepository.findDetailedBySelector(updated.id || token.id);
  }

  async revokeToken({ tokenSelector, actorUserId }) {
    const token = await this.inspectToken(tokenSelector);
    const affectedBotIds = token.used_by_bot_id ? [token.used_by_bot_id] : [];

    await this._stopAffectedBots(affectedBotIds);

    if (affectedBotIds.length > 0) {
      this.tokenRepository.detachTokenBindingBySelector(tokenSelector);
    }

    return this.setTokenState({
      tokenSelector,
      state: "revoked",
      actorUserId,
    });
  }

  async reassignToken({ tokenSelector, botId, actorUserId }) {
    const targetSubscription =
      await this.mainController.subscriptionManager.getSubscription(botId);
    if (!targetSubscription) {
      throw new Error("Target bot subscription not found.");
    }

    const result = this.tokenRepository.rebindTokenToBot({
      tokenSelector,
      botId,
    });
    await this._restartAffectedBots(
      result.affectedBotIds,
      actorUserId,
      "system_token_reassign",
    );
    await this._audit("Token Reassigned", actorUserId, {
      tokenId: result.token.id,
      clientId: result.token.client_id,
      targetBotId: botId,
      affectedBotIds: result.affectedBotIds,
    });
    return result.token;
  }

  async swapTokens({ firstTokenSelector, secondTokenSelector, actorUserId }) {
    const result = this.tokenRepository.swapTokenBindings(
      firstTokenSelector,
      secondTokenSelector,
    );
    await this._restartAffectedBots(
      result.affectedBotIds,
      actorUserId,
      "system_token_swap",
    );
    await this._audit("Tokens Swapped", actorUserId, {
      firstTokenId: result.firstToken.id,
      firstClientId: result.firstToken.client_id,
      secondTokenId: result.secondToken.id,
      secondClientId: result.secondToken.client_id,
      affectedBotIds: result.affectedBotIds,
    });
    return result;
  }

  async getPoolHealth() {
    return this.mainController.tokenManager.getPoolHealth();
  }

  async _restartAffectedBots(botIds, actorUserId, source) {
    const uniqueBotIds = [...new Set((botIds || []).filter(Boolean))];
    if (uniqueBotIds.length === 0) {
      return;
    }

    const botManager =
      this.mainController.subControllerManager?.localSubController?.botManager;
    for (const botId of uniqueBotIds) {
      if (!botManager?.isBotRunning?.(botId)) {
        continue;
      }

      await this.mainController.subControllerManager.stopBotInServer(botId);
      const subscription =
        await this.mainController.subscriptionManager.getSubscription(botId);
      if (!subscription) {
        continue;
      }

      await this.mainController.subControllerManager.startBotInServer(
        botId,
        subscription.server_id || subscription.serverId,
        subscription,
        {
          actorUserId,
          source,
        },
      );
    }
  }

  async _stopAffectedBots(botIds) {
    const uniqueBotIds = [...new Set((botIds || []).filter(Boolean))];
    if (uniqueBotIds.length === 0) {
      return;
    }

    const botManager =
      this.mainController.subControllerManager?.localSubController?.botManager;
    for (const botId of uniqueBotIds) {
      if (botManager?.isBotRunning?.(botId) === false) {
        continue;
      }

      await this.mainController.subControllerManager.stopBotInServer(botId);
    }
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

export default TokenLifecycleService;
