import chalk from "chalk";
import os from "os";
import fs from "fs";
export default (client) => {
  const pkgPath = `${process.cwd()}/package.json`;
  let pkg = { name: "unknown", version: "0.0.0", description: "" };
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  } catch {}
  const uptime = process.uptime();
  const cpus = os.cpus();
  const memTotal = Math.round((os.totalmem() / 1024 ** 3) * 100) / 100;
  const memFree = Math.round((os.freemem() / 1024 ** 3) * 100) / 100;
  const header =
    chalk.inverse.bold(` ${pkg.name} `) + " " + chalk.dim(`v${pkg.version}`);
  const sep = chalk.gray("────────────────────────────────────────────");
  // console.clear();
  console.log("\n" + sep);
  console.log(header);
  console.log(sep);
  console.log(
    chalk.white.bold("Description:") +
      " " +
      chalk.gray(pkg.description || "No description")
  );
  console.log(
    chalk.white.bold("Node:") +
      " " +
      chalk.cyan(`${process.version} (${process.arch})`)
  );
  console.log(
    chalk.white.bold("Platform:") +
      " " +
      chalk.cyan(`${os.platform()} ${os.release()}`)
  );
  console.log(
    chalk.white.bold("Uptime:") + " " + chalk.green(`${Math.floor(uptime)}s`)
  );
  console.log(
    chalk.white.bold("Memory:") +
      " " +
      chalk.yellow(`${memFree}GB free / ${memTotal}GB total`)
  );
  console.log(
    chalk.white.bold("CPUs:") +
      " " +
      chalk.magenta(`${cpus.length} x ${cpus[0].model}`)
  );
  console.log(
    chalk.white.bold("Logged as:") +
      " " +
      chalk.blueBright(client.user?.tag || client.user?.username || "unknown")
  );
  console.log(sep + "\n");
};
