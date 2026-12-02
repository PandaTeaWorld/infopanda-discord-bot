const { DataTypes } = require('sequelize');
const sequelize = require('../utils/database');

module.exports = sequelize.define(
	'ShopItem',
	{
		guildId: {
			type: DataTypes.STRING(32),
			primaryKey: true,
			allowNull: false,
		},
		itemId: {
			type: DataTypes.STRING(50),
			primaryKey: true,
			allowNull: false,
		},
		name: {
			type: DataTypes.STRING(100),
			allowNull: false,
		},
		description: {
			type: DataTypes.STRING(300),
			allowNull: true,
		},
		price: {
			type: DataTypes.INTEGER,
			allowNull: false,
			validate: { min: 1 },
		},
		stock: {
			type: DataTypes.INTEGER,
			allowNull: true,
			validate: { min: 0 },
		},
		type: {
			type: DataTypes.STRING(10),
			allowNull: false,
			defaultValue: 'item',
			validate: { isIn: [['item', 'role']] },
		},
		roleId: {
			type: DataTypes.STRING(32),
			allowNull: true,
		},
		durationHours: {
			type: DataTypes.INTEGER,
			allowNull: true,
			validate: { min: 1 },
		},
		sellPrice: {
			type: DataTypes.INTEGER,
			allowNull: true,
			validate: { min: 0 },
		},
	},
	{
		tableName: 'economy_shop_items',
		timestamps: false,
	}
);
