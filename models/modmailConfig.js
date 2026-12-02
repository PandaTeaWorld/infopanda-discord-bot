const { DataTypes } = require('sequelize');
const sequelize = require('../utils/database');

module.exports = sequelize.define(
	'ModmailConfig',
	{
		configKey: {
			type: DataTypes.STRING(20),
			primaryKey: true,
			defaultValue: 'main',
		},
		guildId: {
			type: DataTypes.STRING(20),
			allowNull: false,
		},
		staffRoleId: {
			type: DataTypes.STRING(20),
			allowNull: false,
		},
	},
	{
		tableName: 'modmail_config',
	}
);
