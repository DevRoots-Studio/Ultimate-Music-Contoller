/** What the controller can do, and how to begin. */
import { button, card, collapsible, message, rows, text } from "@umc/core/ui/kit.js";

const GUIDE = [
  {
    label: "Get your music bots",
    lines: [
      "**1.** Use `/redeem` with your code and choose the server.",
      "**2.** Press **Invite bots** and add each bot to that server.",
      "**3.** Join a voice channel there and use `/play` with a name or a link.",
      "-# Every bot plays in one voice channel. With three bots, three channels have music.",
    ],
  },
  {
    label: "Listen to music",
    lines: [
      "The music bots have their own commands. These are the most important ones:",
      "`/play` a song, a playlist or a link from YouTube, Spotify, SoundCloud and others",
      "`/search` and choose from the results",
      "`/queue` to change what comes next",
      "`/favorites` for songs you saved with the heart",
      "`/help` of a music bot shows all of them, in English or Arabic.",
      "-# Pause, skip, volume, effects and lyrics are buttons below the song.",
    ],
  },
  {
    label: "Change how a bot looks",
    lines: [
      "Open `/dashboard`, choose a bot and press **Change look**. You can give it a name, a picture and a banner.",
      "**Status and channel** sets what stands under its name and the voice channel where it waits.",
      "**Copy to all bots** gives the others the same.",
    ],
  },
  {
    label: "Share the work",
    lines: [
      "**Admins** of a subscription can start, stop and change its bots. Add them in `/dashboard`.",
      "In the music bots, `/settings` can give a **DJ role** the control over the music. Everyone else can still add songs and vote to skip.",
    ],
  },
  {
    label: "Time and freezing",
    lines: [
      "You get a message 7, 3 and 1 days before the end. **Add a code** in `/dashboard` makes the time longer.",
      "**Freeze** stops the time and the bots, for example during holidays. It is possible once.",
    ],
  },
  {
    label: "When something doesn't work",
    lines: [
      "**The bot is offline:** press **Restart** in `/dashboard`.",
      "**It doesn't join:** it needs the permissions *Connect* and *Speak* in that channel.",
      "**It doesn't answer in chat:** use the slash commands. They always work.",
      "**A song is skipped:** the site refused it. Try another recording.",
    ],
  },
];

const SYSTEM = {
  label: "For system owners",
  lines: [
    "`/system` has everything in one place: subscriptions, tokens, licences, settings, log channels, backups.",
    "To sell a subscription, make a code under **Licences** and send it. To give one away, use **New subscription**.",
    "The stock needs a free token for every new bot. You get a message when fewer than 3 are left.",
  ],
};

export const commands = [
  {
    name: "help",
    description: "How to get music bots and use them",
    async run(request) {
      const { icon } = request;
      const parts = request.isSystemOwner ? [...GUIDE, SYSTEM] : GUIDE;
      await request.show(
        message(
          card(
            "brand",
            text(
              `## ${icon("help")} How it works`,
              "Your own music bots for your server. You control them from here.",
            ),
            collapsible(
              parts.map(({ label, lines }, index) => ({
                label,
                expanded: index === 0,
                components: [text(...lines)],
              })),
            ),
            rows(
              button({
                id: "home.page",
                label: "Dashboard",
                emoji: icon("dashboard"),
                style: "primary",
              }),
              button({ id: "redeem.code", label: "I have a code", emoji: icon("license") }),
              request.isSystemOwner &&
                button({ id: "system.home", label: "System", emoji: icon("stats") }),
            ),
          ),
        ),
      );
    },
  },
  {
    name: "ping",
    description: "See whether everything works",
    async run(request) {
      const { online, playing } = request.core.fleet.statistics();
      const ping = Math.max(0, Math.round(request.controller.client.ws.ping));
      await request.tell(
        "info",
        `Discord answers in ${ping} ms`,
        `${online} music bots are online, ${playing} of them play.`,
      );
    },
  },
];

export const routes = {};
