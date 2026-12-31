import { unavailable } from "./utils/errors.js";

const message = "The bots run in another process, which picks up changes within a minute.";

/**
 * What stands in for the music bots where none run: in the API on its own, in scripts and in
 * tests. The fleet in `@umc/player` has the same methods.
 */
export class OfflineFleet {
  isRunning() {
    return false;
  }

  /** @returns {{ online: boolean, name: string, avatarUrl: string | null } | null} */
  statusOf() {
    return null;
  }

  statistics() {
    return { online: 0, playing: 0, listeners: 0, servers: 0 };
  }

  async start() {}

  async stop() {}

  async stopAll() {}

  async restart() {
    throw unavailable(message);
  }

  /** Makes the bots of a subscription match the database. @returns {Promise<object[]>} the bots that didn't start */
  async applySubscription() {
    return [];
  }

  /** Reads the prefix and the dates again. */
  refreshSubscription() {}

  /** @returns {Promise<string[]>} what Discord didn't accept, for people to read */
  async applyProfile() {
    return [];
  }

  async shutdown() {}
}
