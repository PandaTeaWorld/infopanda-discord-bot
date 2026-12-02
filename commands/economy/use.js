const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const Economy = require('../../models/economy.js');

const HOUR = 60 * 60 * 1000;
const normalize = (value) => String(value).toLowerCase().replace(/[^a-z0-9]/g, '');

function parseObject(value) {
	if (typeof value !== 'string') return value && typeof value === 'object' ? value : {};
	try {
		const parsed = JSON.parse(value);
		return parsed && typeof parsed === 'object' ? parsed : {};
	} catch {
		return {};
	}
}

function fieldName(model, candidates) {
	const attributes = model.constructor.rawAttributes || {};
	return candidates.find((field) => Object.hasOwn(attributes, field));
}

function effectFor(name) {
	const item = normalize(name);
	if (item.includes('padlock')) return 'padlock';
	const isXp = item.includes('xp') || item.includes('experience');
	const isMoney = item.includes('money');
	if (item.includes('double') && isXp && isMoney) return 'doubleBoth';
	if (item.includes('double') && isXp) return 'doubleXp';
	if (item.includes('double') && isMoney) return 'doubleMoney';
	return null;
}

function removeFromInventory(inventory, requested) {
	const wanted = normalize(requested);
	if (Array.isArray(inventory)) {
		const index = inventory.findIndex((entry) => normalize(typeof entry === 'string' ? entry : entry?.name) === wanted);
		if (index === -1) return false;
		const entry = inventory[index];
		if (typeof entry === 'object' && entry !== null && Number(entry.quantity ?? 1) > 1) {
			entry.quantity = Number(entry.quantity) - 1;
		} else {
			inventory.splice(index, 1);
		}
		return true;
	}
	if (inventory && typeof inventory === 'object') {
		const key = Object.keys(inventory).find((name) => normalize(name) === wanted);
		if (!key || Number(inventory[key]) < 1) return false;
		if (Number(inventory[key]) === 1) delete inventory[key];
		else inventory[key] = Number(inventory[key]) - 1;
		return true;
	}
	return false;
}

module.exports = {
	data: new SlashCommandBuilder()
		.setName('use')
		.setDescription('Use an item from your inventory')
		.addStringOption((option) =>
			option.setName('item').setDescription('Item to use').setRequired(true),
		),

	async execute(interaction) {
		const requested = interaction.options.getString('item').trim();
		const effect = effectFor(requested);
		if (!effect) {
			return interaction.reply({ content: 'That item has no usable effect.', flags: MessageFlags.Ephemeral });
		}

		try {
			if (!interaction.deferred && !interaction.replied) {
				await interaction.deferReply({ flags: MessageFlags.Ephemeral });
			}
			const account = await Economy.findOne({
				where: { guildId: interaction.guildId || 'global', userId: interaction.user.id },
			});
			if (!account) {
				return interaction.editReply('You do not have an economy account yet.');
			}

			const inventoryField = fieldName(account, ['inventory', 'items']);
			const buffsField = fieldName(account, ['activeBuffs', 'activeBoosts', 'buffs']);
			if (!inventoryField || !buffsField) {
				return interaction.editReply({
					content: 'The economy model must include an inventory/items field and an activeBuffs/activeBoosts/buffs field.',
				});
			}

			const inventoryValue = account.get(inventoryField);
			const inventory = parseObject(inventoryValue);
			if (!removeFromInventory(inventory, requested)) {
				return interaction.editReply(`You do not have **${requested}** in your inventory.`);
			}

			const buffsValue = account.get(buffsField);
			const buffs = parseObject(buffsValue);
			const now = Date.now();
			if (effect === 'padlock') {
				// The robbery command should decrement this charge when it blocks a robbery.
				buffs.padlock = { charges: Number(buffs.padlock?.charges || 0) + 1 };
			} else {
				const keys = effect === 'doubleBoth' ? ['doubleXp', 'doubleMoney'] : [effect];
				for (const key of keys) {
					buffs[key] = { expiresAt: Math.max(now, Number(buffs[key]?.expiresAt || 0)) + HOUR };
				}
			}

			account.set(inventoryField, typeof inventoryValue === 'string' ? JSON.stringify(inventory) : inventory);
			account.set(buffsField, typeof buffsValue === 'string' ? JSON.stringify(buffs) : buffs);
			await account.save();

			const content = effect === 'padlock'
				? 'Padlock used. It will block one robbery attempt.'
				: 'Potion used. Matching `/work` earnings are doubled for 1 hour.';
			return interaction.editReply({ content });
		} catch (error) {
			console.error('Error using economy item:', error);
			if (error.code === 10062) return;
			if (interaction.deferred || interaction.replied) {
				return interaction.editReply('Could not use that item right now.');
			}
			return interaction.reply({ content: 'Could not use that item right now.', flags: MessageFlags.Ephemeral });
		}
	},
};
