const sequelize = require('../utils/database');
const Sequelize = require('sequelize');

const Guild = require('./guild')(sequelize, Sequelize);
const StaffRoles = require('./staffRoles')(sequelize, Sequelize);
const Economy = require('./economy');
const ShopItem = require('./shopItem');
const RolePurchase = require('./rolePurchase');
const Birthday = require('./birthday')(sequelize);
const ModmailConfig = require('./modmailConfig');
const ModmailTicket = require('./modmailTicket');

module.exports = {
    sequelize,
    Sequelize,
    Guild,
    StaffRoles,
    Economy,
    ShopItem,
    RolePurchase,
    Birthday,
    ModmailConfig,
    ModmailTicket,
};