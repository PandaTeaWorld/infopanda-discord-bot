const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
	return sequelize.define(
		'Birthday',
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
			birthday: {
				type: DataTypes.DATEONLY,
				allowNull: false,
			},
		},
		{
			tableName: 'birthdays',
			timestamps: true,
			indexes: [{ unique: true, fields: ['guildId', 'userId'] }],
		}
	);
};
