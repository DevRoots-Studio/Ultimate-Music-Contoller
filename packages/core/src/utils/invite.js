import { PermissionsBitField } from "discord.js";
import { invalid } from "./errors.js";
import { isValidDiscordId } from "./helpers.js";

const { Flags } = PermissionsBitField;

/** What a music bot needs and nothing more. */
export const MUSIC_BOT_PERMISSIONS = new PermissionsBitField([
  Flags.ViewChannel,
  Flags.SendMessages,
  Flags.SendMessagesInThreads,
  Flags.EmbedLinks,
  Flags.AttachFiles,
  Flags.ReadMessageHistory,
  Flags.UseExternalEmojis,
  Flags.Connect,
  Flags.Speak,
  Flags.UseVAD,
  // For the song title under the voice channel.
  Flags.SetVoiceChannelStatus,
]);

export function buildInviteUrl({ botId, guildId = null }) {
  if (!isValidDiscordId(botId)) throw invalid("A bot invite needs the bot's ID.");
  const url = new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id", botId);
  url.searchParams.set("permissions", MUSIC_BOT_PERMISSIONS.bitfield.toString());
  url.searchParams.set("scope", "bot applications.commands");
  if (guildId) {
    url.searchParams.set("guild_id", guildId);
    url.searchParams.set("disable_guild_select", "true");
  }
  return url.toString();
}
