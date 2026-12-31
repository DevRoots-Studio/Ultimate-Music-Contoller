import {
  entersState,
  getVoiceConnection,
  joinVoiceChannel,
  VoiceConnectionStatus,
} from "@discordjs/voice";
import logger from "@umc/core/utils/logger.js";

const JOIN_TIMEOUT_MS = 20_000;

/** The connection of one bot to one voice channel. */
export class VoiceLink {
  /** @param {{ botId: string, output: import("./audio.js").AudioOutput }} options */
  constructor({ botId, output }) {
    this.group = botId;
    this.output = output;
    this.connection = null;
  }

  /** @param {import("discord.js").VoiceBasedChannel} channel */
  async join(channel) {
    // One process holds many bots. Without a group they would share one connection per server.
    const existing = getVoiceConnection(channel.guild.id, this.group);
    if (
      existing?.joinConfig.channelId === channel.id &&
      existing.state.status === VoiceConnectionStatus.Ready
    ) {
      return;
    }
    const connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
      group: this.group,
      selfDeaf: true,
      selfMute: false,
    });
    if (connection !== this.connection) this._watch(connection);
    try {
      await entersState(connection, VoiceConnectionStatus.Ready, JOIN_TIMEOUT_MS);
    } catch (error) {
      this.leave();
      throw new Error("The voice connection didn't get ready", { cause: error });
    }
    connection.subscribe(this.output.player);
  }

  leave() {
    const { connection } = this;
    this.connection = null;
    if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) {
      connection.destroy();
    }
  }

  _watch(connection) {
    this.connection = connection;
    connection.on("error", (error) =>
      logger.warn(`Voice connection: ${error.message}`, `Bot ${this.group}`),
    );
    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        // Moving to another channel or region looks like a disconnect for a moment.
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
          entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
        ]);
      } catch {
        if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
        if (this.connection === connection) this.connection = null;
      }
    });
  }
}
