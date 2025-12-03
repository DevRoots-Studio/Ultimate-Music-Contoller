import chalk from "chalk";
import {
  Config,
  Guilds,
  Sequelize,
  Stock,
  Subscriptions,
} from "../Database/index.js";
export default class SubscriptionsManager {
  constructor() {
    this.Subscriptions = new Map();
    this.SubControllers = new Map();
  }
  async init() {
    console.log("Initializing Subsctions Manager");
  }
}
