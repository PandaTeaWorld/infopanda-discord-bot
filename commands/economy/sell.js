const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const Economy = require('../../models/economy');

const SELL_RATE = 0.5;

module.exports = {
	data: new SlashCommandBuilder()
		.setName('sell')
		.setDescription('Sell an item from your inventory for Panda Tokens.')
		.addStringOption(option =>
			option.setName('item').setDescription('The inventory item to sell').setRequired(true))
		.addIntegerOption(option =>
			option.setName('amount').setDescription('How many to sell (default: 1)').setMinValue(1)),

	async execute(interaction) {
		const itemName = interaction.options.getString('item').trim();
		const amount = interaction.options.getInteger('amount') || 1;
		const attributes = Economy.rawAttributes || {};
		const currencyField = ['pandaTokens', 'tokens', 'balance'].find(field => attributes[field]) || 'pandaTokens';

		try {
			if (!interaction.deferred && !interaction.replied) {
				await interaction.deferReply({ flags: MessageFlags.Ephemeral });
			}
			const result = await Economy.sequelize.transaction(async transaction => {
				const account = await Economy.findOne({
					where: { guildId: interaction.guildId || 'global', userId: interaction.user.id },
					transaction,
					lock: transaction.LOCK.UPDATE,
				});

				if (!account) return { error: 'You do not have an economy account yet.' };

				let inventory = account.get('inventory');
				if (typeof inventory === 'string') {
					try { inventory = JSON.parse(inventory); } catch { inventory = []; }
				}

				const isArray = Array.isArray(inventory);
				if (!inventory || typeof inventory !== 'object') inventory = isArray ? [] : {};

				let item;
				let key;
				if (isArray) {
					key = inventory.findIndex(entry =>
						(typeof entry === 'string' ? entry : entry?.name)?.toLowerCase() === itemName.toLowerCase());
					if (key !== -1) item = inventory[key];
				} else {
					key = Object.keys(inventory).find(name => name.toLowerCase() === itemName.toLowerCase());
					if (key !== undefined) item = inventory[key];
				}

				if (key === undefined || key === -1) return { error: `You do not have **${itemName}** in your inventory.` };

				const quantity = typeof item === 'object' && item !== null
					? Number(item.quantity ?? item.amount ?? 1)
					: typeof item === 'number' ? item : 1;
				const unitPrice = typeof item === 'object' && item !== null
					? Number(item.sellPrice ?? item.price ?? item.value)
					: NaN;

				if (!Number.isFinite(quantity) || quantity < amount) {
					return { error: `You only have **${Number.isFinite(quantity) ? quantity : 0}** of that item.` };
				}
				if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
					return { error: `**${itemName}** does not have a resale price.` };
				}

				const payout = Math.floor(unitPrice * SELL_RATE) * amount;
				if (payout < 1) return { error: 'That item is not worth enough to sell.' };

				if (isArray) {
					if (typeof item === 'object' && item !== null && 'quantity' in item) item.quantity -= amount;
					else if (typeof item === 'object' && item !== null && 'amount' in item) item.amount -= amount;
					else if (typeof item === 'number') inventory[key] -= amount;
					else if (amount === quantity) inventory.splice(key, 1);
					else return { error: 'This inventory item does not track a sellable quantity.' };
					if (typeof inventory[key] === 'number' && inventory[key] <= 0) inventory.splice(key, 1);
					else if (inventory[key] && typeof inventory[key] === 'object' && (inventory[key].quantity ?? inventory[key].amount) <= 0) inventory.splice(key, 1);
				} else if (typeof item === 'number') {
					inventory[key] -= amount;
					if (inventory[key] <= 0) delete inventory[key];
				} else if (item && typeof item === 'object' && 'quantity' in item) {
					item.quantity -= amount;
					if (item.quantity <= 0) delete inventory[key];
				} else if (item && typeof item === 'object' && 'amount' in item) {
					item.amount -= amount;
					if (item.amount <= 0) delete inventory[key];
				} else if (amount === quantity) {
					delete inventory[key];
				} else {
					return { error: 'This inventory item does not track a sellable quantity.' };
				}

				account.set('inventory', inventory);
				account.set(currencyField, Number(account.get(currencyField) || 0) + payout);
				await account.save({ transaction });
				return { payout };
			});

			if (result.error) return interaction.editReply({ content: result.error });
			return interaction.editReply({
				content: `Sold **${amount} ${itemName}** for **${result.payout} Panda Tokens** (50% resale rate).`,
			});
		} catch (error) {
			console.error('Sell command error:', error);
			if (error.code === 10062) return;
			if (interaction.deferred || interaction.replied) {
				return interaction.editReply('The sale could not be completed. Please try again later.');
			}
			return interaction.reply({ content: 'The sale could not be completed. Please try again later.', flags: MessageFlags.Ephemeral });
		}
	},
};
