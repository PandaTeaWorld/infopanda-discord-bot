const path = require('node:path');
const { Sequelize } = require('sequelize');

// Keep the existing SQLite schema and economy migrations in one database file.
require('../database/database');

module.exports = new Sequelize({
	dialect: 'sqlite',
	storage: process.env.INFO_PANDA_DATABASE_PATH || path.join(__dirname, '../blacklist.sqlite'),
	logging: false,
});
