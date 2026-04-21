import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Collection } from "discord.js";
import Config from "../../src/config/config.js";
import SQLiteService from "../../src/shared/database/SQLiteService.js";
import EmojiService from "../../src/shared/services/EmojiService.js";
import { cleanupTempDatabase, createTempDatabase } from "./helpers.js";

const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X4eUAAAAASUVORK5CYII=",
  "base64",
);

let dbPath = null;
let tempEmojiDir = null;
const originalEmojiDirectory = Config.EMOJIS.DIRECTORY;

function createGuildStub() {
  const emojis = new Collection();
  let nextId = 1;

  return {
    id: "guild_emoji_test",
    emojis: {
      async fetch() {
        return emojis;
      },
      async create({ attachment, name }) {
        assert.ok(Buffer.isBuffer(attachment));
        const emoji = {
          id: `emoji_${nextId += 1}`,
          name,
          animated: false,
          async delete() {
            emojis.delete(emoji.id);
          },
        };
        emojis.set(emoji.id, emoji);
        return emoji;
      },
    },
    members: {
      me: {
        permissions: {
          any() {
            return true;
          },
        },
      },
      async fetchMe() {
        return this.me;
      },
    },
  };
}

async function main() {
  try {
    ({ dbPath } = await createTempDatabase("emoji-service"));

    tempEmojiDir = path.resolve("tmp", `emoji-test-${Date.now()}`);
    fs.mkdirSync(tempEmojiDir, { recursive: true });
    fs.writeFileSync(path.join(tempEmojiDir, "play.png"), ONE_PIXEL_PNG);
    fs.writeFileSync(
      path.join(tempEmojiDir, "core.json"),
      JSON.stringify(
        {
          "player.play": "./play.png",
          "dashboard.view_subscriptions": "./play.png",
        },
        null,
        2,
      ),
    );

    Config.EMOJIS.DIRECTORY = tempEmojiDir;

    const guild = createGuildStub();
    const musicBot = {
      config: {
        botId: "900000000000000001",
        serverId: guild.id,
      },
      client: {
        guilds: {
          cache: new Map([[guild.id, guild]]),
          async fetch(guildId) {
            return guildId === guild.id ? guild : null;
          },
        },
      },
    };

    const service = new EmojiService({
      subControllerManager: {
        localSubController: {
          botManager: {
            getAllBots() {
              return [musicBot];
            },
          },
        },
      },
    });
    await service.initialize();
    const syncResult = await service.syncMusicBot(musicBot);

    assert.equal(syncResult.created, 2);
    const markdown = service.get(
      musicBot.config.botId,
      "player.play",
      "▶️",
    );
    assert.ok(markdown.startsWith("<:"));

    const componentEmoji = service.get(
      musicBot.config.botId,
      "player.play",
      "▶️",
      { asComponent: true },
    );
    assert.equal(componentEmoji.name, "umc_player_play");
    assert.equal(service.get("missing", "player.play", "▶️"), "▶️");

    const persistedService = new EmojiService({});
    const persistedMarkdown = persistedService.get(
      musicBot.config.botId,
      "player.play",
      "▶️",
    );
    assert.equal(persistedMarkdown, markdown);

    console.log("emoji-service-ok");
  } finally {
    Config.EMOJIS.DIRECTORY = originalEmojiDirectory;
    if (tempEmojiDir && fs.existsSync(tempEmojiDir)) {
      fs.rmSync(tempEmojiDir, { recursive: true, force: true });
    }

    if (dbPath) {
      cleanupTempDatabase(dbPath);
    } else {
      SQLiteService.close();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
