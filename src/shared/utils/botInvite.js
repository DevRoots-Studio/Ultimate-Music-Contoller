import { PermissionsBitField } from "discord.js";

export const MUSIC_BOT_INVITE_PERMISSIONS = new PermissionsBitField([
  PermissionsBitField.Flags.ViewChannel,
  PermissionsBitField.Flags.SendMessages,
  PermissionsBitField.Flags.EmbedLinks,
  PermissionsBitField.Flags.AttachFiles,
  PermissionsBitField.Flags.ReadMessageHistory,
  PermissionsBitField.Flags.Connect,
  PermissionsBitField.Flags.Speak,
  PermissionsBitField.Flags.UseVAD,
]);

export function buildBotInvite({ botId, guildId }) {
  if (!botId || typeof botId !== "string") {
    throw new Error("botId is required to build a bot invite.");
  }

  const inviteUrl = new URL("https://discord.com/oauth2/authorize");
  inviteUrl.searchParams.set("client_id", botId);
  inviteUrl.searchParams.set(
    "permissions",
    MUSIC_BOT_INVITE_PERMISSIONS.bitfield.toString(),
  );
  inviteUrl.searchParams.set("scope", "bot");

  if (guildId && typeof guildId === "string") {
    inviteUrl.searchParams.set("guild_id", guildId);
    inviteUrl.searchParams.set("disable_guild_select", "false");
  }

  return inviteUrl.toString();
}

export function resolveInviteRecipientUserIds({ ownerUserId, actorUserId }) {
  return [...new Set([ownerUserId, actorUserId].filter(Boolean))];
}

export default {
  MUSIC_BOT_INVITE_PERMISSIONS,
  buildBotInvite,
  resolveInviteRecipientUserIds,
};
