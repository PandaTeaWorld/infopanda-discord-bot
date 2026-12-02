const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const Economy = require('../../models/economy');

const findEconomyModel = root => {
	const pending = [root];
	const visited = new Set();

	while (pending.length) {
		const candidate = pending.shift();
		if (!candidate || (typeof candidate !== 'object' && typeof candidate !== 'function') || visited.has(candidate)) {
			continue;
		}
		visited.add(candidate);

		if (typeof candidate.findOne === 'function') {
			return candidate;
		}

		pending.push(...Object.values(candidate));
	}

	return null;
};

const Model = findEconomyModel(Economy);

module.exports = {
	name: 'balance',
	aliases: ['bal'],
	deferReplyOptions: {},
	data: new SlashCommandBuilder()
		.setName('balance')
		.setDescription('View your or another member’s balance.')
		.addUserOption(option =>
			option.setName('user').setDescription('Member to check').setRequired(false)
		),

	async execute(interaction) {
		if (!Model) {
			if (interaction.deferred || interaction.replied) {
				return interaction.editReply({ content: 'The economy system is unavailable right now.' });
			}
			return interaction.reply({
				content: 'The economy system is unavailable right now.',
				flags: MessageFlags.Ephemeral,
			});
		}

		if (!interaction.deferred && !interaction.replied) {
			await interaction.deferReply();
		}
		const user = interaction.options.getUser('user') || interaction.user;
		const attributes = Model.rawAttributes || {};
		const choose = names => names.find(name => Object.prototype.hasOwnProperty.call(attributes, name)) || names[0];
		const userField = choose(['userId', 'userID', 'user_id']);
		const guildField = choose(['guildId', 'guildID', 'guild_id']);
		const where = { [userField]: user.id };

		if (interaction.guildId && Object.prototype.hasOwnProperty.call(attributes, guildField)) {
			where[guildField] = interaction.guildId;
		}
		const row = await Model.findOne({ where });
		const values = row ? (row.get ? row.get({ plain: true }) : row) : {};
		const cash = Number(values[choose(['cash', 'wallet', 'balance'])] || 0);
		const bank = Number(values[choose(['bank', 'bankBalance', 'bank_balance'])] || 0);
		const pandaTokens = Number(values.tokens || 0);
		const silverBamboos = Number(values[choose(['silverBamboos', 'silverBamboo', 'silver_bamboos', 'silver_bamboo'])] || 0);
		const goldenPandaTokens = Number(values[choose(['goldenPandaTokens', 'goldenPandaToken', 'golden_panda_tokens', 'golden_panda_token'])] || 0);
		const money = amount => amount.toLocaleString('en-US');

		const embed = new EmbedBuilder()
			.setColor('#98FF98')
			.setAuthor({ name: `${user.username}'s balance`, iconURL: user.displayAvatarURL() })
			.addFields(
				{ name: 'Wallet cash', value: money(cash), inline: true },
				{ name: 'Bank balance', value: money(bank), inline: true },
				{ name: 'Net worth', value: money(cash + bank), inline: true },
				{ name: 'Panda Tokens', value: money(pandaTokens), inline: true },
				{ name: 'Silver bamboos', value: money(silverBamboos), inline: true },
				{ name: 'Golden panda tokens', value: money(goldenPandaTokens), inline: true }
			);

		return interaction.editReply({ embeds: [embed] });
	},
};
