const { DataTypes } = require('sequelize');
const sequelize = require('../utils/database');

function jsonField(name) {
	return {
		type: DataTypes.TEXT,
		allowNull: false,
		defaultValue: '{}',
		get() {
			const value = this.getDataValue(name);
			return typeof value === 'string' ? JSON.parse(value) : value;
		},
		set(value) {
			this.setDataValue(name, typeof value === 'string' ? JSON.stringify(JSON.parse(value)) : JSON.stringify(value ?? {}));
		},
	};
}

module.exports = sequelize.define(
	'Economy',
	{
		guildId: {
			type: DataTypes.STRING(32),
			primaryKey: true,
			allowNull: false,
			defaultValue: 'global',
		},
		userId: {
			type: DataTypes.STRING(32),
			primaryKey: true,
			allowNull: false,
		},
		balance: {
			type: DataTypes.INTEGER,
			allowNull: false,
			defaultValue: 0,
			validate: { min: 0 },
		},
		wallet: {
			type: DataTypes.INTEGER,
			allowNull: false,
			defaultValue: 0,
			validate: { min: 0 },
		},
		bank: {
			type: DataTypes.INTEGER,
			allowNull: false,
			defaultValue: 0,
			validate: { min: 0 },
		},
		silverBamboos: {
			type: DataTypes.INTEGER,
			allowNull: false,
			defaultValue: 0,
			validate: { min: 0 },
		},
		tokens: {
			type: DataTypes.INTEGER,
			allowNull: false,
			defaultValue: 0,
			validate: { min: 0 },
		},
		goldenPandaTokens: {
			type: DataTypes.INTEGER,
			allowNull: false,
			defaultValue: 0,
			validate: { min: 0 },
		},
		currency: {
			type: DataTypes.STRING(100),
			allowNull: false,
			defaultValue: 'coins',
		},
		startingBalance: {
			type: DataTypes.INTEGER,
			allowNull: false,
			defaultValue: 0,
			validate: { min: 0 },
		},
		inventory: jsonField('inventory'),
		activeBuffs: jsonField('activeBuffs'),
		lastClaim: DataTypes.DATE,
		lastWeekly: DataTypes.DATE,
		lastMonthly: DataTypes.DATE,
	},
	{
		tableName: 'economy_accounts',
		timestamps: false,
	}
);
