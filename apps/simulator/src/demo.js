/** Fills a world with what a system has after a few weeks, so that no page is empty. */
import { secretOf } from "./sim/fakes.js";
import { nextId } from "./sim/SimDiscord.js";

const SERVERS = ["Night Owls", "Study Hall", "Rally Club", "Kitchen Radio"];
const DAY = 86_400_000;

const sqlTime = (time) => new Date(time).toISOString().slice(0, 19).replace("T", " ");

/** @param {import("./sim/World.js").World} world */
export async function fillWithDemo(world, { coverUrl }) {
  const { core, discord, sources, system } = world;
  const by = system.id;
  discord.guild.name = "Blue Hour";
  sources.catalog.forEach((track, index) => {
    track.thumbnail = coverUrl(index);
  });
  const names = ["Echo", "Juniper", "Marlow"];
  for (const [index, bot] of world.bots.entries()) {
    await core.bots.updateProfile(bot.id, { name: names[index] }, { by: world.owner.id });
  }
  await core.subscriptions.addAdmin(world.subscriptionId, world.sam.id, { by: world.owner.id });

  const owners = ["Yusuf", "Mira", "Tarek", "June"].map((name) => discord.addPerson(name));
  for (const [index, name] of SERVERS.entries()) {
    const guildId = nextId();
    world.servers.set(guildId, { id: guildId, name });
    for (let number = 0; number < 2; number += 1) {
      await core.tokens.add(secretOf(nextId()), { by });
    }
    const { subscription } = await core.subscriptions.create({
      ...{ guildId, ownerId: owners[index].id, maxBots: index + 1 > 2 ? 2 : 1, by },
      duration: ["90d", "4d", "30d", "14d"][index],
    });
    if (index === 2) await core.subscriptions.freeze(subscription.id, { by });
    if (index === 3) await core.subscriptions.cancel(subscription.id, { by });
  }

  core.licenses.create({ duration: "30d", maxBotsPerUse: 2, maxUses: 1, note: "For Mira", by });
  core.licenses.create({ duration: "7d", maxBotsPerUse: 1, maxUses: 50, note: "Trial week", by });

  const plays = [3, 9, 14, 11, 26, 31, 12, 8, 17, 22, 19, 41, 38, 24];
  const now = Date.now();
  core.db.transaction(() => {
    plays.forEach((amount, index) => {
      for (let number = 0; number < amount; number += 1) {
        const track = sources.catalog[(number * number + index) % sources.catalog.length];
        const at = now - (plays.length - 1 - index) * DAY - number * 60_000;
        core.db.run(
          `INSERT INTO play_history (bot_id, guild_id, user_id, url, title, duration, played_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            ...[world.bots[0].id, discord.guild.id, world.owner.id],
            ...[track.url, track.title, track.duration, sqlTime(at)],
          ],
        );
      }
    });
  });

  world.join(world.owner);
  world.join(world.sam);
  world.join(world.lina, world.other);
  await world.command(world.owner, "play", { query: "Bohemian Rhapsody" });
  await world.command(world.sam, "play", { query: "list 12" });
}
