import { Client, GatewayIntentBits } from "discord.js";
import { CommandKit } from "commandkit";
import { Sequelize, YamlConfig } from "./Database/index.js";
import path from "path";
import chalk from "chalk";

class MainController {
  constructor() {}

  async Init() {
    console.log(chalk.cyan("Initializing Discord client..."));
    const client = new Client({ intents: Object.values(GatewayIntentBits) });
    const token = await YamlConfig.get("controllerToken");
    if (token) {
      client.token = token;
      console.log(chalk.green("Token loaded successfully ✅"));
    } else {
      console.log(
        chalk.yellow("No token found, the client may not login properly ⚠️")
      );
    }
    this.client = client;
    console.log(chalk.cyan("Loading dev IDs..."));
    this.DevGuildsIds = (await YamlConfig.get("devGuildsIds"))?.filter(Boolean);
    this.DevUsersIds = (await YamlConfig.get("devUsersIds"))?.filter(Boolean);
    this.DevRolesIds = (await YamlConfig.get("devRolesIds"))?.filter(Boolean);
    console.log(chalk.green("Dev IDs loaded ✅"));

    console.log(chalk.cyan("Initializing CommandKit..."));
    this.commandKit = new CommandKit({
      client,
      commandsPath: path.resolve("src/Commands"),
      eventsPath: path.resolve("src/Events"),
      validationsPath: path.resolve("src/Validations"),
      devGuildIds: this.DevGuildsIds || [],
      devUserIds: this.DevUsersIds || [],
      devRoleIds: this.DevRolesIds || [],
    });
    console.log(chalk.green("CommandKit initialized ✅"));
  }

  async Start() {
    console.log(chalk.cyan("Starting MainController..."));
    await this.InitDatabase();
    await this.Init();
    console.log(chalk.cyan("Logging in client..."));
    await this.client.login();
    console.log(chalk.green.bold("Client logged in successfully ✅"));
  }

  async InitDatabase() {
    console.log(chalk.cyan("Initializing database..."));
    try {
      await Sequelize.sync();
      console.log(chalk.green.bold("Database initialized successfully ✅"));
    } catch (err) {
      console.log(chalk.red.bold("Database ERROR:"), chalk.gray(err.message));
    }
  }
  async addToTheDatabase() {}
}

export default MainController;
