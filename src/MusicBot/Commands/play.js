import { PermissionsBitField } from "discord.js";
import { isYoutubeUrl } from "../../shared/utils/isYoutubeURL.js";
import { classify } from "../../shared/services/RamadanContentGuardService.js";
import logger from "../../shared/utils/logger.js";
import { emojiLine, emojiText } from "../Utils/emoji.js";

export default {
  name: "play",
  aliases: ["p", "شغل"],
  description: "Play a song or playlist",
  scope: "voice",
  execute: async (message, args, bot) => {
    const { channel } = message.member.voice;

    if (!channel) {
      // return await message.reply("❌ | You need to be in a voice channel!");
      return;
    }

    const permissions = channel.permissionsFor(message.client.user);
    if (
      !permissions.has(PermissionsBitField.Flags.Connect) ||
      !permissions.has(PermissionsBitField.Flags.Speak)
    ) {
      return await message.reply(
        emojiLine(
          bot,
          "common.error",
          "❌",
          "I need permissions to join and speak in your voice channel!",
        ),
      );
    }

    const string = args.join(" ");
    if (!string) {
      return await message.reply(
        emojiLine(
          bot,
          "common.error",
          "❌",
          "Please provide a song URL or name!",
        ),
      );
    }

    // Ramadan mode: only allow Islamic content (Quran, nasheeds, lectures, etc.)
    // MUST run guard before any play – read current value at run time (BotManager or config).
    const ramadanEnabled =
      typeof bot.config.manager?.getRamadanModeEnabled === "function"
        ? await bot.config.manager.getRamadanModeEnabled()
        : bot.config.subscription?.ramadanModeEnabled === true;
    logger.info(`Ramadan mode: ${ramadanEnabled}`, "play");
    if (ramadanEnabled) {
      const urlCheck = isYoutubeUrl(string);
      const plugin = bot.distube.plugins.find((p) => p.yt);

      // Single video or search: check this one request
      if (!urlCheck.isValid || !urlCheck.isPlaylist) {
        let title;
        if (urlCheck.isValid && urlCheck.videoId && plugin?.yt) {
          try {
            const info = await plugin.yt.getBasicInfo(urlCheck.videoId, {
              client: "WEB_EMBEDDED",
            });
            title = info?.basic_info?.title ?? undefined;
          } catch {
            // Leave title undefined; guard will use URL only
          }
        }
        const result = await classify(string, {
          title: title || undefined,
          url: urlCheck.isValid ? string : undefined,
        });
        logger.info(`Classify result: ${JSON.stringify(result)}`, "play");
        if (!result.allowed) {
          return await message.reply(
            `${emojiText(bot, "common.warning", "⚠️")} **Ramadan mode** – This content is not allowed. ${result.reason || "Only Islamic content (Quran, nasheeds, lectures) is allowed."}`,
          );
        }
      } else {
        // Playlist URL: check every track before adding any (so we never add music from a mixed playlist)
        if (!plugin?.yt) {
          return await message.reply(
            `${emojiText(bot, "common.warning", "⚠️")} **Ramadan mode** – Cannot verify playlist content. Use single tracks or search instead.`,
          );
        }
        try {
          const pl = await plugin.yt.getPlaylist(urlCheck.playlistId);
          const items = (pl.items || []).filter((i) => i.id != null);
          if (items.length === 0) {
            return await message.reply(
              `${emojiText(bot, "common.warning", "⚠️")} **Ramadan mode** – Could not read playlist tracks. Try single tracks or another playlist.`,
            );
          }
          const maxCheck = 100; // Limit to avoid long delay and API cost
          const toCheck = items.slice(0, maxCheck);
          for (const item of toCheck) {
            let trackTitle;
            try {
              const info = await plugin.yt.getBasicInfo(item.id, {
                client: "WEB_EMBEDDED",
              });
              trackTitle = info?.basic_info?.title;
            } catch {
              trackTitle = null;
            }
            const result = await classify(trackTitle || string, {
              title: trackTitle || undefined,
              url: `https://www.youtube.com/watch?v=${item.id}`,
            });
            if (!result.allowed) {
              return await message.reply(
                `${emojiText(bot, "common.warning", "⚠️")} **Ramadan mode** – This playlist contains content that is not allowed. ${result.reason || "Only Islamic content is allowed."}`,
              );
            }
          }
          if (items.length > maxCheck) {
            return await message.reply(
              `${emojiText(bot, "common.warning", "⚠️")} **Ramadan mode** – Playlists with more than 100 tracks cannot be checked. Use a shorter playlist or add tracks one by one.`,
            );
          }
        } catch (err) {
          return await message.reply(
            `${emojiText(bot, "common.warning", "⚠️")} **Ramadan mode** – Could not verify playlist: ${err.message || "Unknown error"}.`,
          );
        }
      }
      // Guard passed; only now do we proceed to play (below).
    }

    const searchingMsg = await message.reply(
      emojiLine(bot, "common.search", "🔍", `Searching for \`${string}\`...`),
    );
    try {
      await bot.ensureGuildVoiceReadyForJoin(message.guild, channel.id);
      await bot.distube.play(channel, string, {
        member: message.member,
        textChannel: message.channel,
        message,
      });
    } catch (e) {
      console.error(e);
      await message.reply(
        emojiLine(bot, "common.error", "❌", `An error occurred: ${e.message}`),
      );
    } finally {
      await searchingMsg
        .delete()
        .catch((err) =>
          console.warn(
            `[play] Failed to delete searching message: ${err.message}`,
          ),
        );
    }
  },
};
