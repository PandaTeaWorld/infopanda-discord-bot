const { Events, PermissionFlagsBits } = require('discord.js');
const { DadJokeRole } = require('../models');

const channelCooldowns = new Map();
const cooldownMs = 10 * 1000;

module.exports = {
	name: Events.MessageCreate,
	async execute(message) {
		if (message.author.bot || !message.guild || !message.member) return;

		const match = /\bI['’]m\s+([^.!?\r\n]+)/i.exec(message.content);
		if (!match) return;

		const isManager = message.member.permissions.has(PermissionFlagsBits.ManageGuild);
		if (!isManager) {
			let allowedRoles;
			try {
				allowedRoles = await DadJokeRole.findAll({
					attributes: ['roleId'],
					where: { guildId: message.guild.id },
				});
			} catch (error) {
				console.error('Failed to load dad joke role allowlist:', error);
				return;
			}
			const allowedRoleIds = new Set(allowedRoles.map(entry => entry.roleId));
			if (!message.member.roles.cache.some(role => allowedRoleIds.has(role.id))) return;
		}

		const now = Date.now();
		const lastResponseAt = channelCooldowns.get(message.channelId) || 0;
		if (now - lastResponseAt < cooldownMs) return;

		const subject = match[1].trim().replace(/[,;:]+$/, '').slice(0, 100);
		if (!subject) return;

		channelCooldowns.set(message.channelId, now);
		try {
			await message.reply({
				content: `Hi ${subject}, I'm Dad!`,
				allowedMentions: { parse: [], repliedUser: false },
			});
		} catch (error) {
			console.error('Failed to send a dad joke response:', error);
		}
	},
};