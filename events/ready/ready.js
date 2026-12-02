const { Events } = require('discord.js');
const shopRoleExpiry = require('../../utils/shopRoleExpiry');

module.exports = {
	name: Events.ClientReady,
	once: true,
	execute(client) {
		console.log(`Ready! Logged in as ${client.user.tag}`);
		shopRoleExpiry.start(client);
	},
};