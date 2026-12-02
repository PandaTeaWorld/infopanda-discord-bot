const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const economyModule = require('../../models/economy.js');
function findEconomyModel(value, visited = new Set()) {
	if (!value || (typeof value !== 'object' && typeof value !== 'function') || visited.has(value)) {
		return null;
	}
	visited.add(value);
	if (typeof value.findOne === 'function' && typeof value.create === 'function') {
		return value;
	}
	for (const key of ['Economy', 'default', 'economy']) {
		const model = findEconomyModel(value[key], visited);
		if (model) return model;
	}
	for (const nested of Object.values(value)) {
		const model = findEconomyModel(nested, visited);
		if (model) return model;
	}
	return null;
}
const Economy = findEconomyModel(economyModule);
const DAILY_REWARD = 1;
const DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000;

module.exports = {
	data: new SlashCommandBuilder()
		.setName('daily')
		.setDescription('Claim 1 panda token once per day.'),

	async execute(interaction) {
		if (!Economy) {
			return interaction.reply({ content: 'The economy model is not configured correctly.', flags: MessageFlags.Ephemeral });
		}
		if (!interaction.deferred && !interaction.replied) {
			await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		}
		const userId = interaction.user.id;
		const guildId = interaction.guildId || 'global';
		const now = new Date();
		let account = await Economy.findOne({ where: { guildId, userId } });
		if (!account) {
			account = await Economy.create({ guildId, userId, tokens: 0, lastClaim: null });
		}
		const lastClaim = account.lastClaim ? new Date(account.lastClaim) : null;

		if (lastClaim && now - lastClaim < DAILY_COOLDOWN_MS) {
			return interaction.editReply({ content: 'You have already claimed your daily panda token.' });
		}

		account.tokens = (account.tokens || 0) + DAILY_REWARD;
		account.lastClaim = now;
		await account.save();
		return interaction.editReply(`You claimed 1 panda token! Your balance is now ${account.tokens}.`);
	},
};
