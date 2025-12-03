import { DataTypes } from "sequelize";
import Sequelize from "../Config/Sequelize.js";
import { Guilds } from "./Guild.js";
import { Stock } from "./Stock.js";

export const Subscriptions = Sequelize.define(
  "Subscriptions",
  {
    subscriptionId: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    subscriper: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    duration: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    beginsAt: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
    endsAt: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    adminsIds: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: [],
    },
  },
  {
    tableName: "Subscriptions",
    timestamps: true,
  }
);

// One Subscription belongs to one Guild
Subscriptions.belongsTo(Guilds, { foreignKey: "guildId" });
Guilds.hasMany(Subscriptions, { foreignKey: "guildId" });

// One Subscription has many bots (Music type only)
Subscriptions.belongsToMany(Stock, {
  through: "SubscriptionBots",
  as: "bots",
  foreignKey: "subscriptionId",
  otherKey: "clientId", // يطابق الـ PK تبع Stock
});
Stock.belongsToMany(Subscriptions, {
  through: "SubscriptionBots",
  as: "subscriptions",
  foreignKey: "clientId", // PK تبع Stock
  otherKey: "subscriptionId",
});
