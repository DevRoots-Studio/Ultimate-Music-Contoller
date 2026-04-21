import assert from "node:assert/strict";
import MusicBot from "../../src/MusicBot/MusicBot.js";

function createGuild(id) {
  let leaveCalls = 0;

  return {
    id,
    async leave() {
      leaveCalls += 1;
    },
    getLeaveCalls() {
      return leaveCalls;
    },
  };
}

function createBot({
  serverId = "guild_expected",
  subscriptionId = "sub_guard",
  auditCalls,
} = {}) {
  return new MusicBot({
    botId: "bot_guard",
    serverId,
    token: "discord.token.guard",
    ownerId: "owner_guard",
    profile: {},
    subscription: {
      id: subscriptionId,
      server_id: serverId,
    },
    manager: {
      subController: {
        mainController: {
          auditManager: {
            async log(payload) {
              auditCalls.push(payload);
            },
          },
        },
      },
    },
  });
}

async function main() {
  {
    const auditCalls = [];
    const bot = createBot({ auditCalls });
    const guild = createGuild("guild_expected");

    const allowed = await bot._enforceAuthorizedGuildMembership(
      guild,
      "guild_join_guard",
      { logJoin: true },
    );

    assert.equal(allowed, true);
    assert.equal(guild.getLeaveCalls(), 0);
    assert.equal(auditCalls.length, 0);
  }

  {
    const auditCalls = [];
    const bot = createBot({ auditCalls });
    const guild = createGuild("guild_other");

    const allowed = await bot._enforceAuthorizedGuildMembership(
      guild,
      "guild_join_guard",
      { logJoin: true },
    );

    assert.equal(allowed, false);
    assert.equal(guild.getLeaveCalls(), 1);
    assert.equal(auditCalls.length, 2);
    assert.equal(auditCalls[0].action, "Unauthorized Guild Join Detected");
    assert.equal(auditCalls[0].details.expectedGuildId, "guild_expected");
    assert.equal(auditCalls[0].details.actualGuildId, "guild_other");
    assert.equal(auditCalls[1].action, "Bot Left Unauthorized Guild");
    assert.equal(auditCalls[1].details.source, "guild_join_guard");
  }

  {
    const auditCalls = [];
    const bot = createBot({ auditCalls });
    const allowedGuild = createGuild("guild_expected");
    const unauthorizedGuild = createGuild("guild_extra");
    bot.client = {
      guilds: {
        cache: new Map([
          [allowedGuild.id, allowedGuild],
          [unauthorizedGuild.id, unauthorizedGuild],
        ]),
      },
    };

    await bot._reconcileAuthorizedGuilds("ready_guild_reconcile");

    assert.equal(allowedGuild.getLeaveCalls(), 0);
    assert.equal(unauthorizedGuild.getLeaveCalls(), 1);
    assert.equal(auditCalls.length, 1);
    assert.equal(auditCalls[0].action, "Bot Left Unauthorized Guild");
    assert.equal(auditCalls[0].details.source, "ready_guild_reconcile");
    assert.equal(auditCalls[0].details.actualGuildId, "guild_extra");
  }

  {
    const auditCalls = [];
    const bot = createBot({ serverId: null, auditCalls });
    const guild = createGuild("guild_any");
    bot.client = {
      guilds: {
        cache: new Map([[guild.id, guild]]),
      },
    };

    await bot._reconcileAuthorizedGuilds("ready_guild_reconcile");

    assert.equal(guild.getLeaveCalls(), 1);
    assert.equal(auditCalls.length, 1);
    assert.equal(auditCalls[0].action, "Bot Left Unauthorized Guild");
    assert.equal(
      auditCalls[0].details.reason,
      "missing_expected_guild_assignment",
    );
    assert.equal(auditCalls[0].details.expectedGuildId, null);
  }

  console.log("musicbot-guild-guard-ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
