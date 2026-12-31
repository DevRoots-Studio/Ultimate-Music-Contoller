/**
 * The whole system in the browser, without Discord: a pretended server with people and channels at
 * /sim, and the real API and dashboard next to it. Nothing here touches real data.
 *
 *   pnpm sim               with demo data
 *   pnpm sim --empty       with one bot and nothing else
 */
import "./sim/env.js";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createApp } from "@umc/api/app.js";
import { readConfig } from "@umc/api/config.js";
import Config from "@umc/core/config/config.js";
import { coverOf } from "./covers.js";
import { fillWithDemo } from "./demo.js";
import { Simulator } from "./Simulator.js";
import { World } from "./sim/World.js";

const HOST = "127.0.0.1";
const port = Number(process.env.SIM_PORT) || 4777;
const isEmpty = process.argv.includes("--empty");
const publicUrl = `http://localhost:${port}`;
const page = new URL("./page.html", import.meta.url);

const world = await World.create({
  bots: isEmpty ? 1 : 3,
  spare: 2,
  controller: true,
  prefix: "!",
});
if (!isEmpty) {
  await fillWithDemo(world, { coverUrl: (index) => `${publicUrl}/sim/covers/${index}.svg` });
}
const app = await createApp(
  world.core,
  readConfig({ API_PORT: String(port), API_AUTH_MOCK_DISCORD: "true" }),
);
const api = app.getHttpAdapter().getInstance();
const simulator = new Simulator(world);

const send = (response, status, type, body) => {
  response.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  response.end(body);
};
const sendJson = (response, status, body) =>
  send(response, status, "application/json", JSON.stringify(body));

async function readBody(request) {
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 100_000) throw new Error("Too much");
  }
  return JSON.parse(text);
}

async function answer(request, response, { pathname, searchParams }) {
  if (pathname === "/sim") return send(response, 200, "text/html", fs.readFileSync(page));
  const cover = /^\/sim\/covers\/(\d+)\.svg$/.exec(pathname);
  if (cover) return send(response, 200, "image/svg+xml", coverOf(Number(cover[1])));
  const icon = /^\/sim\/icons\/(\w+)\.png$/.exec(pathname);
  if (icon) {
    const file = path.join(Config.EMOJIS.DIRECTORY, `${icon[1]}.png`);
    if (!fs.existsSync(file)) return sendJson(response, 404, { error: "No such icon" });
    return send(response, 200, "image/png", fs.readFileSync(file));
  }
  if (pathname === "/sim/events") return simulator.listen(response);
  if (pathname === "/sim/state") {
    return sendJson(response, 200, simulator.state(searchParams.get("as")));
  }
  if (pathname === "/sim/act" && request.method === "POST") {
    // Another website can't send this type without asking first, and nobody answers that.
    if (!request.headers["content-type"]?.startsWith("application/json")) {
      return sendJson(response, 415, { error: "Send JSON." });
    }
    try {
      return sendJson(response, 200, await simulator.act(await readBody(request)));
    } catch (error) {
      return sendJson(response, 400, { error: error.message });
    }
  }
  return sendJson(response, 404, { error: "Not found" });
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, publicUrl);
  if (url.pathname === "/sim" || url.pathname.startsWith("/sim/")) {
    void answer(request, response, url);
  } else api(request, response);
});
server.listen(port, HOST, () => {
  process.stdout.write(
    `\n  Simulated Discord   ${publicUrl}/sim\n  Dashboard           ${publicUrl}\n\n`,
  );
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    server.closeAllConnections();
    server.close();
    await app.close();
    await world.close();
    process.exit(0);
  });
}
