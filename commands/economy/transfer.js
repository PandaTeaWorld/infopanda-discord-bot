const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const Economy = require('../../models/economy');

module.exports = {
	name: 'transfer',
	aliases: ['pay'],
	description: 'Transfer Panda Tokens to another server member.',
	data: new SlashCommandBuilder()
		.setName('transfer')
		.setDescription('Transfer Panda Tokens to another server member.')
		.addUserOption(option =>
			option
				.setName('member')
				.setDescription('The member to pay.')
				.setRequired(true),
		)
		.addIntegerOption(option =>
			option
				.setName('amount')
				.setDescription('The number of Panda Tokens to transfer.')
				.setMinValue(1)
				.setRequired(true),
		),

	async execute(interaction) {
		try {
			await interaction.deferReply({ flags: MessageFlags.Ephemeral });

			if (!interaction.inGuild()) {
				return interaction.editReply('Transfers can only be made in a server.');
			}

			const recipient = interaction.options.getUser('member');
			const amount = interaction.options.getInteger('amount');

			if (recipient.id === interaction.user.id) {
				return interaction.editReply('You cannot transfer Panda Tokens to yourself.');
			}
			if (recipient.bot) {
				return interaction.editReply('You cannot transfer Panda Tokens to a bot.');
			}
			const result = await Economy.sequelize.transaction(async transaction => {
				const [sender] = await Economy.findOrCreate({
					where: { guildId: interaction.guildId, userId: interaction.user.id },
					defaults: { guildId: interaction.guildId, userId: interaction.user.id },
					transaction,
				});
				const receiver = await Economy.findOne({
					where: { guildId: interaction.guildId, userId: recipient.id },
					transaction,
				});

				if (!receiver) return { success: false, reason: 'recipient_not_found' };
				if (Number(sender.tokens) < amount) return { success: false, reason: 'insufficient_funds' };

				sender.tokens -= amount;
				receiver.tokens = Number(receiver.tokens) + amount;
				await sender.save({ transaction });
				await receiver.save({ transaction });
				return { success: true };
			});

			if (!result?.success) {
				const messages = {
					insufficient_funds: 'You do not have enough Panda Tokens for that transfer.',
					recipient_not_found: 'The recipient does not have an economy account.',
				};
				return interaction.editReply(messages[result?.reason] || 'The transfer could not be completed.');
			}

			return interaction.editReply(
				`Transferred **${amount.toLocaleString()} Panda Tokens** to <@${recipient.id}>.`,
			);
		} catch (error) {
			if (error.code === 10062) {
				return;
			}
			console.error('Panda Token transfer failed:', error);
			if (interaction.deferred || interaction.replied) {
				return interaction.editReply('The transfer failed. Please try again later.');
			}
		}
	},
};
