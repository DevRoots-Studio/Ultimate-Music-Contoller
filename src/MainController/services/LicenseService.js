import logger from "../../shared/utils/logger.js";

class LicenseService {
  constructor(mainController) {
    this.mainController = mainController;
  }

  async initialize() {
    logger.info("Initializing License Service...", "LicenseService");
    logger.success("License Service initialized", "LicenseService");
  }

  async validateRedeemableCode(code, beneficiaryUserId = null) {
    try {
      return await this.mainController.licenseManager.validateLicense(
        code,
        beneficiaryUserId,
      );
    } catch (error) {
      if (
        beneficiaryUserId &&
        error.message.includes("subscription owner") &&
        this.mainController.auditManager
      ) {
        await this.mainController.auditManager.log({
          category: "redeems",
          action: "License beneficiary blocked",
          userId: beneficiaryUserId,
          status: "failed",
          details: { code, beneficiaryUserId, reason: error.message },
        });
      }
      throw error;
    }
  }

  async consumeForCreate({
    code,
    actorUserId,
    beneficiaryUserId,
    subscriptionId,
    maxBots,
  }) {
    const license = await this.validateRedeemableCode(code, beneficiaryUserId);
    if (maxBots > license.maxBots) {
      throw new Error(
        `This license only allows up to ${license.maxBots} bots.`,
      );
    }

    const result = await this.mainController.licenseManager.consumeLicenseUsage(
      {
        code,
        actorUserId,
        beneficiaryUserId,
        subscriptionId,
        operation: "create_subscription",
      },
    );
    await this._logConsumption({
      code,
      actorUserId,
      beneficiaryUserId,
      subscriptionId,
      operation: "create_subscription",
      usageId: result.usageId,
    });
    return result;
  }

  async consumeForExtend({
    code,
    actorUserId,
    beneficiaryUserId,
    subscriptionId,
  }) {
    await this.validateRedeemableCode(code, beneficiaryUserId);

    const result = await this.mainController.licenseManager.consumeLicenseUsage(
      {
        code,
        actorUserId,
        beneficiaryUserId,
        subscriptionId,
        operation: "extend_subscription",
      },
    );
    await this._logConsumption({
      code,
      actorUserId,
      beneficiaryUserId,
      subscriptionId,
      operation: "extend_subscription",
      usageId: result.usageId,
    });
    return result;
  }

  async rollbackConsumption({ usageId, code, beneficiaryUserId }) {
    let rolledBack = false;
    if (usageId) {
      rolledBack =
        await this.mainController.licenseManager.revertUsageRecord(usageId);
    }

    if (!rolledBack && code && beneficiaryUserId) {
      rolledBack = await this.mainController.licenseManager.revertLicenseUsage(
        code,
        beneficiaryUserId,
      );
    }

    if (rolledBack && this.mainController.auditManager) {
      await this.mainController.auditManager.log({
        category: "redeems",
        action: "License rollback executed",
        userId: beneficiaryUserId,
        details: { code, beneficiaryUserId, usageId },
      });
    }

    return rolledBack;
  }

  async _logConsumption({
    code,
    actorUserId,
    beneficiaryUserId,
    subscriptionId,
    operation,
    usageId,
  }) {
    if (!this.mainController.auditManager) return;

    await this.mainController.auditManager.log({
      category: "redeems",
      action: "License code consumed",
      userId: actorUserId,
      details: {
        code,
        actorUserId,
        beneficiaryUserId,
        subscriptionId,
        operation,
        usageId,
      },
    });
  }

  async createManagedCode({
    duration,
    maxUses = 1,
    maxBots = 1,
    note = "",
    expiresAt = null,
    actorUserId,
  }) {
    const normalizedExpiresAt = this._normalizeOptionalDate(expiresAt);
    return this.mainController.licenseManager.createLicense(
      duration,
      maxUses,
      note,
      actorUserId,
      maxBots,
      normalizedExpiresAt,
    );
  }

  async disableManagedCode({ code, actorUserId }) {
    const license =
      this.mainController.licenseManager.licenseRepository.findByCode(code);
    if (!license) {
      throw new Error("License code not found.");
    }

    await this.mainController.licenseManager.disableLicense(code);
    await this.mainController.auditManager?.log({
      category: "high",
      action: "License Code Disabled",
      userId: actorUserId,
      details: { code },
    });
    return this.mainController.licenseManager.licenseRepository.findByCode(
      code,
    );
  }

  async deleteManagedCode({ code, actorUserId }) {
    const license =
      this.mainController.licenseManager.licenseRepository.findByCode(code);
    if (!license) {
      throw new Error("License code not found.");
    }

    await this.mainController.licenseManager.deleteLicense(code);
    await this.mainController.auditManager?.log({
      category: "high",
      action: "License Code Deleted",
      userId: actorUserId,
      details: { code },
    });
    return license;
  }

  async inspectCode(code) {
    const license =
      this.mainController.licenseManager.licenseRepository.findByCode(code);
    if (!license) {
      throw new Error("License code not found.");
    }

    return license;
  }

  async getUsageByCode(code, limit = 25) {
    const license = await this.inspectCode(code);
    return {
      license,
      usage:
        this.mainController.licenseManager.licenseRepository.listUsageByCode(
          code,
          limit,
        ),
    };
  }

  _normalizeOptionalDate(value) {
    if (value == null || value === "") {
      return null;
    }

    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) {
      throw new Error("Invalid expires_at value. Use an ISO-8601 timestamp.");
    }

    return parsed.toISOString();
  }
}

export default LicenseService;
