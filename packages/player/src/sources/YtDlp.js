import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { TOOLS_DIR } from "@umc/core/paths.js";
import Config from "@umc/core/config/config.js";
import { unavailable } from "@umc/core/utils/errors.js";
import logger from "@umc/core/utils/logger.js";

const RELEASES = "https://github.com/yt-dlp/yt-dlp/releases";
const UPDATE_EVERY_MS = 24 * 60 * 60_000;
const RUN_TIMEOUT_MS = 40_000;
const DOWNLOAD_TIMEOUT_MS = 180_000;
const MAX_AT_ONCE = 6;

const BUILDS = {
  "win32-x64": "yt-dlp.exe",
  "win32-arm64": "yt-dlp_arm64.exe",
  "linux-x64": "yt-dlp_linux",
  "linux-arm64": "yt-dlp_linux_aarch64",
  "darwin-x64": "yt-dlp_macos",
  "darwin-arm64": "yt-dlp_macos",
};

/** Problems that a second try doesn't solve, in the words of yt-dlp. */
const PERMANENT =
  /private video|video unavailable|has been removed|not available in your country|members-only|unsupported url|account.*terminated|copyright/i;

/**
 * The yt-dlp program, which knows how to get a stream out of a thousand sites. It is downloaded
 * from its own releases, checked against their checksums and renewed daily: sites change often.
 */
export class YtDlp {
  constructor({ file = process.env.YTDLP_PATH || null } = {}) {
    this.fixedFile = file;
    this.ready = null;
    this.checkedAt = 0;
    this.running = 0;
    this.waiting = [];
  }

  /** What yt-dlp knows about an address or a search. @param {string[]} [options] */
  async json(target, options = []) {
    const file = await this._file();
    const cookies = Config.YOUTUBE.COOKIES_PATH;
    const hasCookies = cookies && (await fs.stat(cookies).catch(() => null));
    const output = await this._limited(() =>
      this._run(file, [
        ...["--dump-single-json", "--skip-download", "--no-warnings", "--no-progress"],
        ...["--ignore-config", "--no-call-home", "--socket-timeout", "15"],
        // YouTube hides its addresses behind JavaScript. Node is already here to run it.
        ...["--js-runtimes", `node:${process.execPath}`],
        ...(hasCookies ? ["--cookies", cookies] : []),
        ...options,
        "--",
        target,
      ]),
    );
    return JSON.parse(output);
  }

  _run(file, args) {
    return new Promise((resolve, reject) => {
      execFile(
        file,
        args,
        { timeout: RUN_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
        (error, stdout, stderr) => {
          if (!error) return resolve(stdout);
          const line = stderr
            .trim()
            .split("\n")
            .findLast((text) => text.startsWith("ERROR"));
          const failure = new Error(
            error.killed ? "yt-dlp took too long" : (line ?? "yt-dlp failed").slice(0, 300),
          );
          failure.permanent = PERMANENT.test(failure.message);
          return reject(failure);
        },
      );
    });
  }

  async _limited(work) {
    if (this.running >= MAX_AT_ONCE) await new Promise((resolve) => this.waiting.push(resolve));
    this.running += 1;
    try {
      return await work();
    } finally {
      this.running -= 1;
      this.waiting.shift()?.();
    }
  }

  async _file() {
    if (this.fixedFile) return this.fixedFile;
    const isDue = Date.now() - this.checkedAt > UPDATE_EVERY_MS;
    if (!this.ready || isDue) {
      const previous = this.ready;
      this.checkedAt = Date.now();
      const update = this._update();
      update.catch((error) => {
        // Offline at the first start: ask again at the next song, not tomorrow.
        if (!previous) this.ready = null;
        logger.warn(`yt-dlp wasn't updated: ${error.message}`, "YtDlp");
      });
      // Songs keep playing with the old version while a new one downloads.
      this.ready = previous ? previous.then((file) => update.catch(() => file)) : update;
      if (previous) return previous;
    }
    return this.ready;
  }

  async _update() {
    const name = BUILDS[`${process.platform}-${process.arch}`];
    if (!name) throw unavailable("There is no yt-dlp for this system. Set YTDLP_PATH.");
    const info = path.join(TOOLS_DIR, "yt-dlp.json");
    await fs.mkdir(TOOLS_DIR, { recursive: true });
    const installed = await fs
      .readFile(info, "utf8")
      .then(JSON.parse)
      .catch(() => null);
    const installedFile =
      installed && (await fs.stat(path.join(TOOLS_DIR, installed.file)).catch(() => null))
        ? path.join(TOOLS_DIR, installed.file)
        : null;
    try {
      const latest = await fetch(`${RELEASES}/latest`, {
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      const version = /\/tag\/([\w.-]+)$/.exec(latest.headers.get("location") ?? "")?.[1];
      if (!version) throw new Error("the latest version is unknown");
      if (installedFile && installed.version === version) return installedFile;
      return await this._download(name, version, info, installedFile);
    } catch (error) {
      if (!installedFile) throw unavailable("yt-dlp can't be downloaded right now.", error);
      logger.warn(`Using yt-dlp ${installed.version}: ${error.message}`, "YtDlp");
      return installedFile;
    }
  }

  async _download(name, version, info, oldFile) {
    const base = `${RELEASES}/download/${version}`;
    const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
    const get = async (file) => {
      const response = await fetch(`${base}/${file}`, { signal });
      if (!response.ok) throw new Error(`the download answered ${response.status}`);
      return response;
    };
    logger.info(`Downloading yt-dlp ${version}`, "YtDlp");
    const [sums, data] = await Promise.all([
      get("SHA2-256SUMS").then((response) => response.text()),
      get(name).then(async (response) => Buffer.from(await response.arrayBuffer())),
    ]);
    const expected = sums
      .split("\n")
      .map((line) => line.trim().split(/\s+/))
      .find(([, file]) => file === name)?.[0];
    const actual = createHash("sha256").update(data).digest("hex");
    if (!expected || expected !== actual) throw new Error("the checksum doesn't match");

    // A new name per version: the running program can't be replaced on Windows.
    const file = `yt-dlp-${version}${path.extname(name) === ".exe" ? ".exe" : ""}`;
    const target = path.join(TOOLS_DIR, file);
    await fs.writeFile(`${target}.part`, data, { mode: 0o755 });
    await fs.rename(`${target}.part`, target);
    await fs.writeFile(info, JSON.stringify({ version, file }));
    if (oldFile && oldFile !== target) await fs.rm(oldFile, { force: true }).catch(() => {});
    return target;
  }
}
