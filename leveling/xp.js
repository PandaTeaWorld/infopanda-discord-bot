// Requires client.leveling.getXp(guildId, userId) and setXp(guildId, userId, xp).
module.exports = {
	data: new (require('discord.js').SlashCommandBuilder)()
			.setName('xp')
			.setDescription('View or manage a server member’s XP (staff only).')
			.addStringOption(option => option.setName('action').setDescription('XP action').setRequired(true).addChoices(
				{ name: 'View', value: 'view' },
				{ name: 'Add', value: 'add' },
				{ name: 'Remove', value: 'remove' },
				{ name: 'Set', value: 'set' },
			))
			.addUserOption(option => option.setName('member').setDescription('Server member').setRequired(true))
			.addIntegerOption(option => option.setName('amount').setDescription('XP amount for add, remove, or set').setMinValue(0)),
	name: 'xp',
	description: 'View or manage a server member’s XP (staff only).',
	usage: 'xp <view|add|remove|set> <@member|userId> [amount]',

	async execute(message, args = [], client = message.client) {
		const isInteraction = typeof message.isChatInputCommand === 'function' && message.isChatInputCommand();
		if (!message.guild) {
			return message.reply('This command can only be used in a server.');
		}

		const permissions = isInteraction ? message.memberPermissions : message.member.permissions;
		if (!permissions.has('ManageGuild') && !permissions.has('Administrator')) {
			return message.reply('You need the Manage Server permission to use this command.');
		}

		const action = isInteraction ? message.options.getString('action') : (args[0] || '').toLowerCase();
		const targetId = isInteraction ? message.options.getUser('member').id : (args[1] || '').replace(/[<@!>]/g, '');
		const member = (isInteraction ? message.options.getMember('member') : message.mentions.members.first())
			|| message.guild.members.cache.get(targetId);

		if (!['view', 'add', 'remove', 'set'].includes(action) || !member) {
			return message.reply(`Usage: ${this.usage}`);
		}

		let amount;
		if (action !== 'view') {
			const amountValue = isInteraction ? message.options.getInteger('amount') : args[2];
			amount = Number(amountValue);
			if (amountValue === null || amountValue === undefined || !Number.isSafeInteger(amount) || amount < 0) {
				return message.reply('Amount must be a non-negative whole number.');
			}
		}

		const leveling = client && client.leveling;
		if (!leveling || typeof leveling.getXp !== 'function' || typeof leveling.setXp !== 'function') {
			return message.reply('XP storage is not configured for this bot.');
		}

		try {
			const currentXp = await leveling.getXp(message.guild.id, member.id);
			if (!Number.isSafeInteger(currentXp) || currentXp < 0) {
				throw new Error('Stored XP must be a non-negative integer.');
			}

			let updatedXp = currentXp;
			if (action === 'add') updatedXp = currentXp + amount;
			if (action === 'remove') updatedXp = Math.max(0, currentXp - amount);
			if (action === 'set') updatedXp = amount;

			if (!Number.isSafeInteger(updatedXp)) {
				return message.reply('That XP value exceeds the supported limit.');
			}

			if (action !== 'view') {
				await leveling.setXp(message.guild.id, member.id, updatedXp);
			}

			return message.reply(`${member.user.tag} has ${updatedXp} XP${action === 'view' ? '.' : ` (was ${currentXp}).`}`);
		} catch (error) {
			console.error('XP command failed:', error);
			return message.reply('Could not access or update XP.');
		}
	},
};
