const { DataTypes } = require('sequelize');
const sequelize = require('../utils/database');

module.exports = sequelize.define(
	'RolePurchase',
	{
		id: {
			type: DataTypes.INTEGER,
			primaryKey: true,
			autoIncrement: true,
		},
		guildId: {
			type: DataTypes.STRING(32),
			allowNull: false,
		},
		userId: {
			type: DataTypes.STRING(32),
			allowNull: false,
		},
		itemId: {
			type: DataTypes.STRING(50),
			allowNull: false,
		},
		roleId: {
			type: DataTypes.STRING(32),
			allowNull: false,
		},
		expiresAt: {
			type: DataTypes.DATE,
			allowNull: false,
		},
	},
	{
		tableName: 'economy_role_purchases',
		timestamps: false,
		indexes: [{ fields: ['guildId', 'userId', 'roleId', 'expiresAt'] }],
	}
);
