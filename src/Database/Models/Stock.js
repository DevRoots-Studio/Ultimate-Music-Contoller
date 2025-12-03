import { DataTypes } from "sequelize";
import Sequelize from "../Config/Sequelize.js";

export const Stock = Sequelize.define(
  "Stock",
  {
    clientId: {
      type: DataTypes.STRING, // Snowflake → STRING
      allowNull: false,
      primaryKey: true,
    },
    token: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    type: {
      type: DataTypes.ENUM("music", "sub", "unused"),
      defaultValue: "unused",
    },
    name: DataTypes.STRING,
    fixedChannelId: DataTypes.STRING,
    tempChannelId: DataTypes.STRING,
    online: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
      allowNull: false,
    },
  },
  {
    tableName: "Stock",
    timestamps: true,
  }
);
