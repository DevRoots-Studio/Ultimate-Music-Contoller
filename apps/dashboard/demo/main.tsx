import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect } from "react";
import { MemoryRouter, useNavigate } from "react-router";
import { setTheme } from "../src/lib/theme";
import { start } from "../src/root";
import { useToast } from "../src/ui/toast";
import { advance, control, positionOf } from "./player";
import { pretendServer, routesOf } from "./server";
import { type DemoBot, World } from "./world";

/**
 * The real dashboard for the website, with an invented system instead of a server. It tells the
 * website which song to play, because the music is made there.
 */
const world = new World();

/** The bot whose music people hear now. Only a click in its player makes it heard. */
let heard: DemoBot | null = null;
let told = "";

const tell = (message: object) => {
  if (window.parent !== window) window.parent.postMessage(message, location.origin);
};

function tellSound() {
  const isHeard = heard?.online && heard.player.current && !heard.player.isPaused;
  if (!isHeard) heard = null;
  const { current, filter, volume, since } = heard?.player ?? {};
  const sound = current ? { loop: current.loop, filter, volume, since } : null;
  const text = JSON.stringify(sound);
  if (text === told) return;
  told = text;
  tell({ type: "sound", sound });
}

const routes = routesOf(world, (bot) => {
  if (bot.player.current && !bot.player.isPaused) heard = bot;
});
window.fetch = pretendServer(routes, tellSound);

/** Live events come from the invented system too. */
class Events {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  #listener = (event: object) => this.onmessage?.({ data: JSON.stringify(event) });
  constructor() {
    world.listeners.add(this.#listener);
    queueMicrotask(() => this.onopen?.());
  }
  close() {
    world.listeners.delete(this.#listener);
  }
}
window.EventSource = Events as unknown as typeof EventSource;

let seconds = 0;
setInterval(() => {
  if (document.hidden) return;
  seconds += 1;
  for (const bot of world.bots) {
    const { current } = bot.player;
    if (!bot.online || !current || positionOf(bot.player) < current.duration) continue;
    advance(bot.player);
    world.emit({ type: "player", botId: bot.id });
  }
  tellSound();
  // People come and go, so the numbers live a little.
  if (seconds % 12 === 0) {
    const entry = world.subscriptions[Math.floor(Math.random() * 3)];
    const channel = entry?.channels[0];
    if (!entry || !channel) return;
    channel.people = Math.max(1, channel.people + (Math.random() < 0.5 ? -1 : 1));
    for (const bot of world.botsOf(entry.id)) world.emit({ type: "bot", botId: bot.id });
  }
}, 1_000);

/** Opens the page that the website asks for, and keeps links from leaving the example. */
function Guide({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const say = useToast();
  const client = useQueryClient();
  useEffect(() => {
    const open = ({ origin, data }: MessageEvent<{ type?: string; page?: string }>) => {
      if (origin !== location.origin) return;
      if (data.type === "silence") heard = null;
      if (data.type !== "open") return;
      world.isSignedIn = true;
      void client.invalidateQueries({ queryKey: ["me"] });
      const first = world.bots[0];
      const bot = first?.id;
      if (data.page === "player" && first?.online && first.player.current) {
        if (first.player.isPaused) control(first.player, { action: "toggle" });
        heard = first;
        tellSound();
        void client.invalidateQueries({ queryKey: ["player", bot] });
      }
      void navigate(
        (bot && { player: `/bots/${bot}`, look: `/bots/${bot}/look` }[data.page ?? ""]) ||
          `/system/${data.page ?? ""}`,
      );
    };
    const hold = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.("a[href]");
      if (!link || link.getAttribute("href")?.startsWith("#")) return;
      if (link.getAttribute("href")!.includes("/auth/login")) {
        event.preventDefault();
        world.isSignedIn = true;
        void client.invalidateQueries({ queryKey: ["me"] });
      } else if (link.matches("[target=_blank], [download]")) {
        event.preventDefault();
        say("success", "This link works in the real dashboard. Here it leads nowhere.");
      } else if (event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1) {
        // The pages of the example have no addresses, so they can't open in a new tab.
        event.preventDefault();
      }
    };
    window.addEventListener("message", open);
    document.addEventListener("click", hold, true);
    document.addEventListener("auxclick", hold, true);
    return () => {
      window.removeEventListener("message", open);
      document.removeEventListener("click", hold, true);
      document.removeEventListener("auxclick", hold, true);
    };
  }, [client, navigate, say]);
  useEffect(() => tell({ type: "ready" }), []);
  return children;
}

// It starts dark, whatever the device prefers, because the website shows it in a dark frame.
setTheme("dark");
start((app) => (
  <MemoryRouter initialEntries={["/system"]}>
    <Guide>{app}</Guide>
  </MemoryRouter>
));
