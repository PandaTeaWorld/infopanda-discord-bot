const { DataTypes } = require('sequelize');
const sequelize = require('../utils/database');

module.exports = sequelize.define(
	'ModmailTicket',
	{
		id: {
			type: DataTypes.INTEGER,
			primaryKey: true,
			autoIncrement: true,
		},
		guildId: {
			type: DataTypes.STRING(20),
			allowNull: false,
		},
		userId: {
			type: DataTypes.STRING(20),
			allowNull: false,
		},
		status: {
			type: DataTypes.STRING(10),
			allowNull: false,
			defaultValue: 'open',
			validate: { isIn: [['open', 'closed']] },
		},
		closedAt: {
			type: DataTypes.DATE,
			allowNull: true,
		},
		closedBy: {
			type: DataTypes.STRING(20),
			allowNull: true,
		},
	},
	{
		tableName: 'modmail_tickets',
		indexes: [
			{
				name: 'idx_modmail_one_open_ticket_per_user',
				unique: true,
				fields: ['guildId', 'userId'],
				where: { status: 'open' },
			},
			{
				name: 'idx_modmail_guild_status',
				fields: ['guildId', 'status'],
			},
		],
	}
);
