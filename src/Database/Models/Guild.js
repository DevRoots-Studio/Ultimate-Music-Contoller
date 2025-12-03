import { DataTypes } from "sequelize";
import Sequelize from "../Config/Sequelize.js";
import { Stock } from "./Stock.js";

export const Guilds = Sequelize.define(
  "Guilds",
  {
    guildId: {
      type: DataTypes.STRING,
      primaryKey: true,
      allowNull: false,
      unique: true,
    },
    logsChannelId: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    prefix: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "!",
    },
  },
  {
    tableName: "Guilds",
    timestamps: true,
  }
);

// One Guild has one subController bot
Guilds.hasOne(Stock, { as: "subController", foreignKey: "guildControllerId" });
Stock.belongsTo(Guilds, {
  as: "controlledGuild",
  foreignKey: "guildControllerId",
});
