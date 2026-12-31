import assert from "node:assert/strict";
import path from "node:path";
import { readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";

async function listJavaScriptFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listJavaScriptFiles(fullPath)));
      continue;
    }

    if (entry.isFile() && entry.name.endsWith(".js")) {
      files.push(fullPath);
    }
  }

  return files.sort();
}

async function importFreshModule(filePath, index) {
  const moduleUrl = pathToFileURL(filePath);
  moduleUrl.searchParams.set("smoke", `${Date.now()}_${index}`);
  return import(moduleUrl.href);
}

function toJson(component) {
  return typeof component?.toJSON === "function" ? component.toJSON() : component;
}

function collectSelectMenus(payload) {
  const selectMenus = [];

  const visit = (component) => {
    const json = toJson(component);
    if (!json || typeof json !== "object") {
      return;
    }

    if (typeof json.custom_id === "string" && Array.isArray(json.options)) {
      selectMenus.push(json);
    }

    if (Array.isArray(json.components)) {
      for (const child of json.components) {
        visit(child);
      }
    }
  };

  for (const component of payload?.components || []) {
    visit(component);
  }

  return selectMenus;
}

function createSubscription(index, overrides = {}) {
  const botId = `${String(index + 1).padStart(18, "1")}`;
  return {
    id: `sub_${index + 1}`,
    status: "active",
    end_date: new Date("2031-01-01T00:00:00.000Z").toISOString(),
    max_bots: 1,
    botId,
    bots: [{ botId }],
    ...overrides,
  };
}

function createInteraction(overrides = {}) {
  return {
    user: { id: "user_1" },
    guildId: "guild_1",
    customId: "",
    values: [],
    replied: false,
    deferred: false,
    deferredUpdate: false,
    lastReply: null,
    lastEditReply: null,
    isButton: () => false,
    isModalSubmit: () => false,
    isStringSelectMenu: () => false,
    async deferReply() {
      this.deferred = true;
    },
    async deferUpdate() {
      this.deferredUpdate = true;
    },
    async reply(payload) {
      this.replied = true;
      this.lastReply = payload;
      return payload;
    },
    async editReply(payload) {
      this.replied = true;
      this.lastEditReply = payload;
      return payload;
    },
    ...overrides,
  };
}

async function validateControllerCommands(rootDirectory) {
  const commandsDirectory = path.join(rootDirectory, "src", "MainController", "commands");
  const files = await listJavaScriptFiles(commandsDirectory);
  const seenNames = new Map();

  for (const [index, filePath] of files.entries()) {
    const module = await importFreshModule(filePath, index);

    assert.equal(typeof module.run, "function", `Missing run() in ${filePath}`);
    assert.ok(module.data, `Missing slash command data in ${filePath}`);

    const json = module.data.toJSON();
    assert.equal(typeof json.name, "string", `Invalid slash command name in ${filePath}`);

    if (seenNames.has(json.name)) {
      throw new Error(
        `Duplicate slash command name "${json.name}" in ${filePath} and ${seenNames.get(json.name)}`,
      );
    }

    seenNames.set(json.name, filePath);
  }
}

async function validateMusicCommands(rootDirectory) {
  const commandsDirectory = path.join(rootDirectory, "src", "MusicBot", "Commands");
  const files = await listJavaScriptFiles(commandsDirectory);
  const seenNames = new Map();
  const seenAliases = new Map();

  for (const [index, filePath] of files.entries()) {
    const module = await importFreshModule(filePath, index);
    const command = module.default;

    assert.ok(command && typeof command === "object", `Missing default command export in ${filePath}`);
    assert.equal(typeof command.name, "string", `Missing command name in ${filePath}`);
    assert.equal(typeof command.execute, "function", `Missing execute() in ${filePath}`);

    if (seenNames.has(command.name)) {
      throw new Error(
        `Duplicate music command name "${command.name}" in ${filePath} and ${seenNames.get(command.name)}`,
      );
    }
    seenNames.set(command.name, filePath);
  }

  for (const [index, filePath] of files.entries()) {
    const module = await importFreshModule(filePath, `${index}_alias`);
    const command = module.default;
    const aliases = Array.isArray(command.aliases) ? command.aliases : [];

    for (const alias of aliases) {
      assert.equal(typeof alias, "string", `Invalid alias in ${filePath}`);

      if (alias === command.name) {
        throw new Error(`Alias "${alias}" duplicates the command name in ${filePath}`);
      }

      if (seenNames.has(alias)) {
        throw new Error(
          `Alias "${alias}" in ${filePath} conflicts with command name in ${seenNames.get(alias)}`,
        );
      }

      if (seenAliases.has(alias)) {
        throw new Error(
          `Duplicate alias "${alias}" in ${filePath} and ${seenAliases.get(alias)}`,
        );
      }

      seenAliases.set(alias, filePath);
    }
  }
}

async function validateDashboardCommand(rootDirectory) {
  const { run } = await importFreshModule(
    path.join(rootDirectory, "src", "MainController", "commands", "Public", "dashboard.js"),
    "dashboard",
  );

  const oversizedSubscriptions = Array.from({ length: 30 }, (_, index) =>
    createSubscription(index),
  );
  const zeroBotSubscriptions = [
    createSubscription(0, { botId: null, bots: [] }),
    createSubscription(1, { botId: null, bots: [] }),
  ];

  const baseController = {
    subscriptionManager: {
      async getUserSubscriptions() {
        return oversizedSubscriptions;
      },
    },
    botProfileManager: {
      async getBotProfile(botId) {
        return { name: `Bot ${botId.slice(-4)}` };
      },
    },
  };

  const oversizedInteraction = createInteraction();
  await run({
    interaction: oversizedInteraction,
    client: { mainController: baseController },
  });

  const oversizedSelect = collectSelectMenus(oversizedInteraction.lastEditReply).find(
    (menu) => menu.custom_id === "dashboard_select_bot",
  );
  assert.ok(oversizedSelect, "Dashboard bot select menu was not rendered");
  assert.equal(oversizedSelect.options.length, 25, "Dashboard bot select menu must clamp to 25 options");

  const zeroBotInteraction = createInteraction();
  await run({
    interaction: zeroBotInteraction,
    client: {
      mainController: {
        ...baseController,
        subscriptionManager: {
          async getUserSubscriptions() {
            return zeroBotSubscriptions;
          },
        },
      },
    },
  });

  const zeroBotSelect = collectSelectMenus(zeroBotInteraction.lastEditReply).find(
    (menu) => menu.custom_id === "dashboard_select_bot",
  );
  assert.equal(zeroBotSelect, undefined, "Dashboard should not render an empty bot select menu");
}

async function validateDashboardHandler(rootDirectory) {
  const { default: dashboardHandler } = await importFreshModule(
    path.join(
      rootDirectory,
      "src",
      "MainController",
      "events",
      "interactionCreate",
      "dashboardHandler.js",
    ),
    "dashboard-handler",
  );

  const subscriptions = Array.from({ length: 30 }, (_, index) =>
    createSubscription(index, { bots: [], botId: null }),
  );

  const interaction = createInteraction({
    customId: "dash_view_subs",
    isButton: () => true,
  });

  await dashboardHandler(interaction, {
    mainController: {
      subscriptionManager: {
        async getUserSubscriptions() {
          return subscriptions;
        },
      },
    },
  });

  const selectMenu = collectSelectMenus(interaction.lastEditReply).find(
    (menu) => menu.custom_id === "dashboard_select_sub",
  );
  assert.ok(selectMenu, "Dashboard subscription select menu was not rendered");
  assert.equal(selectMenu.options.length, 25, "Dashboard subscription select menu must clamp to 25 options");
}

async function validateRedeemHandler(rootDirectory) {
  const { default: redeemHandler } = await importFreshModule(
    path.join(
      rootDirectory,
      "src",
      "MainController",
      "events",
      "interactionCreate",
      "redeemHandler.js",
    ),
    "redeem-handler",
  );

  const subscriptions = Array.from({ length: 30 }, (_, index) =>
    createSubscription(index, { max_bots: 2 }),
  );

  const interaction = createInteraction({
    customId: "redeem_extend_CODE123",
    isButton: () => true,
  });

  await redeemHandler(interaction, {
    mainController: {
      subscriptionManager: {
        async getUserSubscriptions() {
          return subscriptions;
        },
      },
    },
  });

  const selectMenu = collectSelectMenus(interaction.lastReply).find(
    (menu) => menu.custom_id === "select_redeem_extend_CODE123",
  );
  assert.ok(selectMenu, "Redeem extend select menu was not rendered");
  assert.equal(selectMenu.options.length, 25, "Redeem extend select menu must clamp to 25 options");
}

async function main() {
  const rootDirectory = process.cwd();

  await validateControllerCommands(rootDirectory);
  await validateMusicCommands(rootDirectory);
  await validateDashboardCommand(rootDirectory);
  await validateDashboardHandler(rootDirectory);
  await validateRedeemHandler(rootDirectory);

  console.log("command-surface-smoke-ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
