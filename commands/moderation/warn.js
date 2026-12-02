const database = require('../../database/database.js');
const { PermissionFlagsBits, SlashCommandBuilder, MessageFlags } = require('discord.js');

const APPEAL_DELAY_MS = 30 * 24 * 60 * 60 * 1000;
const APPEAL_FORM_URL = process.env.APPEAL_FORM_URL;

function getDatabase() {
	return database.db || database.connection || database;
}

function executeSql(sql, values = []) {
	const db = getDatabase();

	if (typeof db.prepare === 'function') {
		return Promise.resolve(db.prepare(sql).run(...values));
	}

	if (typeof db.run === 'function') {
		return new Promise((resolve, reject) => {
			db.run(sql, values, function (error) {
				if (error) return reject(error);
				resolve(this);
			});
		});
	}

	return Promise.reject(new Error('database.js does not expose a supported database connection.'));
}

module.exports = {
	name: 'warn',
	description: 'Warn a member and send warning/mute appeal information.',
	usage: '<member> <reason>',
	data: new SlashCommandBuilder()
		.setName('warn')
		.setDescription('Warn a member and send warning/mute appeal information.')
		.addUserOption(option =>
			option.setName('member').setDescription('The member to warn').setRequired(true)
		)
		.addStringOption(option =>
			option.setName('reason').setDescription('The reason for the warning').setRequired(true)
		),

	async execute(message, args = []) {
		const isInteraction = typeof message.isChatInputCommand === 'function' && message.isChatInputCommand();
		if (!message.guild) return message.reply('This command can only be used in a server.');
		const canManageMessages = isInteraction
			? message.memberPermissions?.has(PermissionFlagsBits.ManageMessages)
			: message.member.permissions.has(PermissionFlagsBits.ManageMessages);
		if (!canManageMessages) {
			return message.reply('You need the Manage Messages permission to use this command.');
		}

		const member = isInteraction
			? await message.guild.members.fetch(message.options.getUser('member').id)
			: message.mentions.members.first();
		const reason = isInteraction
			? message.options.getString('reason').trim()
			: args.slice(1).join(' ').trim();
		if (!member || !reason) {
			if (isInteraction) return message.reply({ content: 'A member and reason are required.', flags: MessageFlags.Ephemeral });
			return message.reply(`Usage: ${message.client.prefix || '!'}warn <@member> <reason>`);
		}
		if (reason.length > 1500) {
			return message.reply('The warning reason must be 1500 characters or fewer.');
		}
		if (member.user.bot) return message.reply('Bots cannot be warned.');

		const warnedAt = Date.now();
		const appealAvailableAt = warnedAt + APPEAL_DELAY_MS;

		try {
			await executeSql(`CREATE TABLE IF NOT EXISTS warnings (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				guild_id TEXT NOT NULL,
				user_id TEXT NOT NULL,
				moderator_id TEXT NOT NULL,
				reason TEXT NOT NULL,
				warned_at INTEGER NOT NULL,
				appeal_available_at INTEGER NOT NULL
			)`);
			await executeSql(
				'INSERT INTO warnings (guild_id, user_id, moderator_id, reason, warned_at, appeal_available_at) VALUES (?, ?, ?, ?, ?, ?)',
				[message.guild.id, member.id, isInteraction ? message.user.id : message.author.id, reason, warnedAt, appealAvailableAt]
			);
		} catch (error) {
			console.error('Unable to save warning:', error);
			return message.reply('I could not save this warning to the database.');
		}

		let dmSent = false;
		try {
			const eligibilityDate = `<t:${Math.floor(appealAvailableAt / 1000)}:F>`;
			const appealInfo = APPEAL_FORM_URL
				? `You may appeal this warning or a mute using this form after ${eligibilityDate} (30 days from today): ${APPEAL_FORM_URL}`
				: `You may appeal this warning or a mute after ${eligibilityDate} (30 days from today). The appeal form link is not configured; please contact the moderators.`;

			await member.send(
				`You have received a warning in **${message.guild.name}**.\nReason: ${reason}\n\n${appealInfo}`
			);
			dmSent = true;
		} catch (_) {
			// Keep the database record even when the member has DMs disabled.
		}

		return message.reply(
			`${member} has been warned. ${dmSent ? 'Appeal information was sent by DM.' : 'I could not DM them; their DMs may be closed.'}`
		);
	},
};
