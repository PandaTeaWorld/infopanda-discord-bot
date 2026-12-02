const database = require('../../database/database.js');
const { SlashCommandBuilder } = require("discord.js");
const muteModel = database.Mute || database.Mutes || database.MutedUser;

module.exports = {
	data: new SlashCommandBuilder()
		.setName('unmute')
		.setDescription('Remove a member mute.'),
	name: 'unmute',
	description: 'Remove a member mute.',
	usage: 'unmute <user ID or mention>',

	async execute(message, args) {
		if (!message.guild) return message.reply('This command can only be used in a server.');

		const hasPermission = message.member.permissions.has
			? message.member.permissions.has('MANAGE_ROLES')
			: message.member.hasPermission('MANAGE_ROLES');
		if (!hasPermission) return message.reply('You need Manage Roles permission to use this command.');

		const userId = (args[0] || '').replace(/[<@!>]/g, '');
		if (!/^\d{17,20}$/.test(userId)) return message.reply(`Usage: ${this.usage}`);
		if (!muteModel || typeof muteModel.destroy !== 'function') {
			console.error('database.js must export a Sequelize mute model with a destroy method.');
			return message.reply('The mute database is not configured correctly.');
		}

		try {
			const removed = await muteModel.destroy({
				where: { guildId: message.guild.id, userId }
			});
			if (!removed) return message.reply('That member is not muted.');

			const member = await message.guild.members.fetch(userId).catch(() => null);
			const muteRole = message.guild.roles.cache.find(role => role.name.toLowerCase() === 'muted');
			if (member && muteRole && member.roles.cache.has(muteRole.id)) {
				await member.roles.remove(muteRole, `Unmuted by ${message.author.tag}`);
			}

			return message.reply('Member unmuted.');
		} catch (error) {
			console.error('Failed to unmute member:', error);
			return message.reply('I could not remove that mute.');
		}
	}
};
