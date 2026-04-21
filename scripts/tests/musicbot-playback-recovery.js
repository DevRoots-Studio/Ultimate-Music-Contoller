import assert from "node:assert/strict";
import MusicBot from "../../src/MusicBot/MusicBot.js";
import errorHandler from "../../src/MusicBot/Events/DisTube/Management/error.js";

function createFailedSong(id = "song_failed") {
  return {
    id,
    name: `Song ${id}`,
    source: "youtube",
    stream: {
      playFromSource: true,
      url: "https://stale.example.com/stream",
    },
    _lastKnownPlaybackSeconds: 87,
    _streamRecoveryAttempts: 0,
  };
}

function createQueue({ songs = [], currentTime = 0 } = {}) {
  const sentMessages = [];
  return {
    id: "queue_recovery",
    songs,
    currentTime,
    _beginTime: 0,
    textChannel: {
      sentMessages,
      async send(payload) {
        sentMessages.push(payload);
      },
    },
    getSentMessages() {
      return sentMessages;
    },
  };
}

function createPlaybackBot(refreshCalls) {
  return {
    distube: {
      plugins: [
        {
          async refreshStreamURL(song) {
            refreshCalls.push(song.id);
            song.stream.url = "https://fresh.example.com/stream";
            song._lastStreamExtractor = "yt-dlp";
            return song.stream.url;
          },
        },
      ],
    },
  };
}

function createMemberCollection(humanCount) {
  const members = Array.from({ length: humanCount }, (_, index) => ({
    user: { bot: false, id: `human_${index}` },
  }));
  members.push({ user: { bot: true, id: "bot_1" } });

  return {
    filter(predicate) {
      return {
        size: members.filter(predicate).length,
      };
    },
  };
}

function createVoiceChannel(id, guildId, humanCount) {
  return {
    id,
    guild: { id: guildId },
    members: createMemberCollection(humanCount),
    isVoiceBased() {
      return true;
    },
  };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  {
    const refreshCalls = [];
    const failedSong = createFailedSong("song_single");
    const queue = createQueue({ songs: [], currentTime: 91 });
    const promise = errorHandler.execute(
      new Error("HTTP 403 while streaming"),
      queue,
      failedSong,
      createPlaybackBot(refreshCalls),
    );

    assert.equal(queue.songs[0], failedSong);
    assert.equal(queue._beginTime, 91);
    assert.equal(failedSong._streamRecoveryAttempts, 1);
    assert.equal(failedSong._lastKnownPlaybackSeconds, 91);

    await promise;

    assert.equal(refreshCalls.length, 1);
    assert.equal(failedSong.stream.url, "https://fresh.example.com/stream");
    assert.equal(queue.getSentMessages().length, 0);
  }

  {
    const refreshCalls = [];
    const nextSong = createFailedSong("song_next");
    const failedSong = createFailedSong("song_multi");
    failedSong._lastKnownPlaybackSeconds = 12;
    const queue = createQueue({ songs: [nextSong], currentTime: 44 });

    await errorHandler.execute(
      new Error("stream timeout"),
      queue,
      failedSong,
      createPlaybackBot(refreshCalls),
    );

    assert.equal(queue.songs[0], failedSong);
    assert.equal(queue.songs[1], nextSong);
    assert.equal(queue._beginTime, 44);
    assert.equal(refreshCalls.length, 1);
  }

  {
    const refreshCalls = [];
    const failedSong = createFailedSong("song_exhausted");
    failedSong._streamRecoveryAttempts = 2;
    const queue = createQueue({ songs: [], currentTime: 12 });

    await errorHandler.execute(
      new Error("HTTP 403 while streaming"),
      queue,
      failedSong,
      createPlaybackBot(refreshCalls),
    );

    assert.equal(queue.songs.length, 0);
    assert.equal(refreshCalls.length, 0);
    assert.equal(queue.getSentMessages().length, 1);
  }

  {
    const bot = new MusicBot({
      botId: "bot_temp_guard",
      serverId: "guild_temp",
      token: "discord.token.guard",
      ownerId: "owner_guard",
      profile: {
        tempChannelId: "temp_channel",
        permChannelId: "perm_channel",
      },
      subscription: {
        id: "sub_temp_guard",
        server_id: "guild_temp",
      },
      manager: {
        subController: {
          mainController: {
            auditManager: {
              async log() {},
            },
          },
        },
      },
    });

    bot._tempChannelEmptyDebounceMs = 10;

    let queueStopCalls = 0;
    let rejoinCalls = 0;
    bot.client = {
      channels: {
        async fetch(channelId) {
          return createVoiceChannel(channelId, "guild_temp", 1);
        },
      },
    };
    bot.distube = {
      getQueue() {
        return {
          async stop() {
            queueStopCalls += 1;
          },
        };
      },
      voices: {
        async leave() {},
      },
    };
    bot._syncTempChannelState = async () => {};
    bot._rejoinTargetChannel = async () => {
      rejoinCalls += 1;
    };

    await bot._checkAndReturnFromTemp(
      createVoiceChannel("temp_channel", "guild_temp", 0),
    );
    await wait(25);

    assert.equal(queueStopCalls, 0);
    assert.equal(rejoinCalls, 0);
  }

  {
    const bot = new MusicBot({
      botId: "bot_temp_guard_stop",
      serverId: "guild_temp",
      token: "discord.token.guard",
      ownerId: "owner_guard",
      profile: {
        tempChannelId: "temp_channel",
        permChannelId: "perm_channel",
      },
      subscription: {
        id: "sub_temp_guard_stop",
        server_id: "guild_temp",
      },
      manager: {
        subController: {
          mainController: {
            auditManager: {
              async log() {},
            },
          },
        },
      },
    });

    bot._tempChannelEmptyDebounceMs = 10;

    let queueStopCalls = 0;
    bot.client = {
      channels: {
        async fetch(channelId) {
          return createVoiceChannel(channelId, "guild_temp", 0);
        },
      },
    };
    bot.distube = {
      getQueue() {
        return {
          async stop() {
            queueStopCalls += 1;
          },
        };
      },
      voices: {
        async leave() {},
      },
    };
    bot._syncTempChannelState = async () => {
      bot.config.profile.tempChannelId = null;
    };
    bot._rejoinTargetChannel = async () => {};

    await bot._checkAndReturnFromTemp(
      createVoiceChannel("temp_channel", "guild_temp", 0),
    );
    await wait(25);

    assert.equal(queueStopCalls, 1);
    assert.equal(bot.config.profile.tempChannelId, null);
  }

  console.log("musicbot-playback-recovery-ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
