const { ActivityType, Events } = require('discord.js');

module.exports = {
	name: Events.ClientReady,
	once: true,
	execute(client) {
		client.user.setPresence({
			activities: [
				{
					name: 'Fortune Telling',
					type: ActivityType.Playing,
				},
				{
					name: 'Custom Status',
					type: ActivityType.Custom,
					state: 'Fortunes are drawn with a blind eye to the future.',
				},
			],
			status: 'online',
		});
	},
};
const { ActivityType, Events } = require('discord.js');

module.exports = {
	name: Events.ClientReady,
	once: true,
	execute(client) {
		client.user.setPresence({
			activities: [
				{
					name: 'Fortune Telling',
					type: ActivityType.Playing,
				},
				{
					name: 'Custom Status',
					type: ActivityType.Custom,
					state: 'Fortunes are drawn with a blind eye to the future.',
				},
			],
			status: 'online',
		});
	},
};