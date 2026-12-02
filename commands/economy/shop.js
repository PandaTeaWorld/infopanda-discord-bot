const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { ShopItem } = require('../../models');

module.exports = {
	deferReplyOptions: {},
	data: new SlashCommandBuilder()
		.setName('shop')
		.setDescription('Displays this server’s shop items.'),

	async execute(interaction) {
		if (!interaction.inGuild()) {
			return interaction.editReply({ content: 'The shop is only available in a server.' });
		}

		try {
			const items = await ShopItem.findAll({
				where: { guildId: interaction.guildId },
				order: [['price', 'ASC'], ['name', 'ASC']],
			});
			if (!items.length) {
				return interaction.editReply({ content: 'There are no items available in this server’s shop.' });
			}

			const embed = new EmbedBuilder()
				.setColor(0x2ecc71)
				.setTitle(`${interaction.guild.name} Shop`)
				.addFields(items.slice(0, 25).map(item => {
					const stock = item.stock === null ? 'Unlimited stock' : item.stock === 0 ? 'Out of stock' : `Stock: ${item.stock}`;
					const kind = item.type === 'role'
						? `Temporary role: <@&${item.roleId}> for ${item.durationHours} hour(s)`
						: 'Inventory item';
					const details = [item.description, kind, stock].filter(Boolean).join('\n');
					return {
						name: `${item.name} (\`${item.itemId}\`) — ${item.price.toLocaleString()} Panda Tokens`,
						value: details.slice(0, 1024),
					};
				}));

			return interaction.editReply({ embeds: [embed] });
		} catch (error) {
			console.error('Failed to load the server shop:', error);
			return interaction.editReply({ content: 'The shop could not be loaded. Please try again later.' });
		}
	},
};
