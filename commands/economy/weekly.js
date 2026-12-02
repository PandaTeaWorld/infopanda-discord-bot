const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const Economy = require('../../models/economy');

const PAYOUT = 3;
const COOLDOWN = 7 * 24 * 60 * 60 * 1000;

function readLegacyUser(userId) {
	try {
		const fs = require('node:fs');
		const path = require('node:path');
		const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'weekly-data.json'), 'utf8'));
		return data && typeof data === 'object' ? data[userId] || null : null;
	} catch (error) {
		if (error.code === 'ENOENT') return null;
		throw error;
	}
}

module.exports = {
	name: 'weekly',
	description: 'Claim your weekly economy payout.',
	data: new SlashCommandBuilder()
		.setName('weekly')
		.setDescription('Claim your weekly economy payout.'),

	async execute(context) {
		const author = context.author || context.user;
		if (!author || author.bot) return;
		const isInteraction = typeof context.isChatInputCommand === 'function' && context.isChatInputCommand();
		if (isInteraction && !context.deferred && !context.replied) {
			try {
				await context.deferReply({ flags: MessageFlags.Ephemeral });
			} catch (error) {
				if (error.code === 10062) return;
				throw error;
			}
		}
		const respond = content => isInteraction ? context.editReply(content) : context.reply(content);

		try {
			const userId = author.id;
			const guildId = context.guildId || 'global';
			const user = await Economy.findOne({ where: { guildId, userId } });
			const legacyUser = user ? null : readLegacyUser(userId);
			const account = user || await Economy.create({
				guildId,
				userId,
				goldenPandaTokens: legacyUser?.goldenPandaTokens || 0,
				lastWeekly: legacyUser?.lastClaim ? new Date(legacyUser.lastClaim) : null,
			});
			const now = Date.now();
			const lastClaim = account.lastWeekly ? new Date(account.lastWeekly).getTime() : 0;
			const timeLeft = COOLDOWN - (now - lastClaim);

			if (timeLeft > 0) {
				const days = Math.floor(timeLeft / (24 * 60 * 60 * 1000));
				const hours = Math.floor((timeLeft % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
				return respond(`Your next weekly payout is available in ${days}d ${hours}h.`);
			}

			account.goldenPandaTokens = (account.goldenPandaTokens || 0) + PAYOUT;
			account.lastWeekly = new Date(now);
			await account.save();

			return respond(`You claimed **${PAYOUT}** golden panda tokens! You now have **${account.goldenPandaTokens.toLocaleString()}** golden panda tokens.`);
		} catch (error) {
			console.error('Weekly payout error:', error);
			return respond('The weekly payout could not be processed. Please try again later.');
		}
	},
};
