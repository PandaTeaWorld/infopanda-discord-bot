const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const economyModule = require('../../models/economy');
let modelsModule;
try {
	modelsModule = require('../../models');
} catch {
	// Some projects do not expose a models index.
}

const MODEL_KEYS = ['Economy', 'economy', 'EconomyModel', 'economyModel', 'default', 'model', 'models'];

function getChildren(value) {
	if (!value || (typeof value !== 'object' && typeof value !== 'function')) return [];
	const keys = new Set([...MODEL_KEYS, 'sequelize', 'db', 'database']);
	try {
		for (const key of Object.keys(value)) keys.add(key);
	} catch {
		// Some module wrappers expose inaccessible properties.
	}
	const children = [];
	for (const key of keys) {
		try {
			if (value[key] !== undefined) children.push(value[key]);
		} catch {
			// Ignore getters that fail while inspecting an export.
		}
	}
	return children;
}

function findEconomyModel(value, visited = new Set(), depth = 0) {
	if (!value || (typeof value !== 'object' && typeof value !== 'function') || visited.has(value) || depth > 10) return null;
	visited.add(value);
	if (typeof value.findOrCreate === 'function' && typeof value.destroy === 'function'
		&& (value.sequelize || value.rawAttributes || value.modelDefinition || typeof value.getTableName === 'function')) return value;
	for (const child of getChildren(value)) {
		const model = findEconomyModel(child, visited, depth + 1);
		if (model) return model;
	}
	return null;
}

function findSequelizeInstance(value, visited = new Set(), depth = 0) {
	if (!value || (typeof value !== 'object' && typeof value !== 'function') || visited.has(value) || depth > 10) return null;
	visited.add(value);
	if (typeof value.define === 'function' && typeof value.authenticate === 'function') return value;
	for (const child of getChildren(value)) {
		const sequelize = findSequelizeInstance(child, visited, depth + 1);
		if (sequelize) return sequelize;
	}
	return null;
}

function findEconomyFactory(value, visited = new Set(), depth = 0) {
	if (!value || (typeof value !== 'object' && typeof value !== 'function') || visited.has(value) || depth > 10) return null;
	visited.add(value);
	if (typeof value === 'function' && !value.findOrCreate) return value;
	for (const key of MODEL_KEYS) {
		let child;
		try {
			child = value[key];
		} catch {
			continue;
		}
		const factory = findEconomyFactory(child, visited, depth + 1);
		if (factory) return factory;
	}
	return null;
}

let economyModelPromise;
async function getEconomyModel(client) {
	const sources = [modelsModule, economyModule, client];
	const existing = sources.map(source => findEconomyModel(source)).find(Boolean);
	if (existing) return existing;
	if (economyModelPromise) return economyModelPromise;

	economyModelPromise = (async () => {
		const sequelize = sources.map(source => findSequelizeInstance(source)).find(Boolean);
		const factory = findEconomyFactory(economyModule) || findEconomyFactory(modelsModule);
		if (!sequelize || !factory) return null;

		const { DataTypes } = require('sequelize');
		const initialized = await factory(sequelize, DataTypes);
		return findEconomyModel(initialized) || findEconomyModel(sequelize.models);
	})();
	try {
		return await economyModelPromise;
	} catch (error) {
		economyModelPromise = null;
		throw error;
	}
}

const CONFIG_USER_ID = '__config__';
const ShopItem = modelsModule?.ShopItem;

function getShopItemId(interaction) {
	const itemId = interaction.options.getString('item-id').trim().toLowerCase();
	return /^[a-z0-9][a-z0-9_-]{0,49}$/.test(itemId) ? itemId : null;
}

async function executeShopManagement(interaction, subcommand, guildId) {
	if (!ShopItem) {
		return interaction.editReply({ content: 'The shop catalog model is not configured.' });
	}

	const itemId = getShopItemId(interaction);
	if (!itemId) {
		return interaction.editReply({ content: 'Item IDs must be 1–50 lowercase letters, numbers, hyphens, or underscores.' });
	}

	if (subcommand === 'shop-add') {
		const name = interaction.options.getString('name').trim();
		const description = interaction.options.getString('description')?.trim() || null;
		const type = interaction.options.getString('type');
		const role = interaction.options.getRole('role');
		const durationHours = interaction.options.getInteger('duration-hours');
		if (type === 'role' && (!role || !durationHours)) {
			return interaction.editReply({ content: 'Temporary role items require a role and duration in hours.' });
		}
		if (role && !role.editable) {
			return interaction.editReply({ content: 'The bot cannot assign that role. Choose a role below the bot’s highest role.' });
		}
		if (type === 'item' && (role || durationHours)) {
			return interaction.editReply({ content: 'Inventory items cannot have a role or role duration.' });
		}
		if (!name) {
			return interaction.editReply({ content: 'Item names cannot be empty.' });
		}

		const [item, created] = await ShopItem.findOrCreate({
			where: { guildId, itemId },
			defaults: {
				guildId,
				itemId,
				name,
				description,
				price: interaction.options.getInteger('price'),
				stock: interaction.options.getInteger('stock'),
				type,
				roleId: role?.id || null,
				durationHours: type === 'role' ? durationHours : null,
				sellPrice: interaction.options.getInteger('sell-price'),
			},
		});
		return interaction.editReply({
			content: created
				? `Added **${item.name}** (\`${item.itemId}\`) to this server’s shop.`
				: `An item with ID \`${itemId}\` already exists in this server’s shop.`,
		});
	}

	const item = await ShopItem.findOne({ where: { guildId, itemId } });
	if (!item) {
		return interaction.editReply({ content: `No shop item with ID \`${itemId}\` exists in this server.` });
	}

	if (subcommand === 'shop-remove') {
		await item.destroy();
		return interaction.editReply({ content: `Removed **${item.name}** (\`${item.itemId}\`) from this server’s shop.` });
	}
	if (subcommand === 'shop-price') {
		item.price = interaction.options.getInteger('price');
		await item.save();
		return interaction.editReply({ content: `Set **${item.name}** to **${item.price.toLocaleString()} Panda Tokens**.` });
	}
	if (subcommand === 'shop-stock') {
		const stock = interaction.options.getInteger('stock');
		const unlimited = interaction.options.getBoolean('unlimited');
		if ((stock === null) === (unlimited !== true)) {
			return interaction.editReply({ content: 'Provide a stock amount, or set unlimited to true.' });
		}
		item.stock = unlimited ? null : stock;
		await item.save();
		return interaction.editReply({
			content: item.stock === null
				? `Set **${item.name}** to unlimited stock.`
				: `Set **${item.name}** stock to **${item.stock}**.`,
		});
	}

	const name = interaction.options.getString('name');
	const description = interaction.options.getString('description');
	const type = interaction.options.getString('type');
	const role = interaction.options.getRole('role');
	const durationHours = interaction.options.getInteger('duration-hours');
	const sellPrice = interaction.options.getInteger('sell-price');
	if (name !== null && !name.trim()) {
		return interaction.editReply({ content: 'Item names cannot be empty.' });
	}
	if (name !== null) item.name = name.trim();
	if (description !== null) item.description = description.trim() || null;
	if (sellPrice !== null) item.sellPrice = sellPrice;

	const nextType = type || item.type;
	if (nextType === 'role') {
		if (role) item.roleId = role.id;
		if (durationHours !== null) item.durationHours = durationHours;
		if (role && !role.editable) {
			return interaction.editReply({ content: 'The bot cannot assign that role. Choose a role below the bot’s highest role.' });
		}
		if (!item.roleId || !item.durationHours) {
			return interaction.editReply({ content: 'Temporary role items require a role and duration in hours.' });
		}
	} else {
		item.roleId = null;
		item.durationHours = null;
	}
	item.type = nextType;
	await item.save();
	return interaction.editReply({ content: `Updated **${item.name}** (\`${item.itemId}\`).` });
}

module.exports = {
	data: new SlashCommandBuilder()
		.setName('economy')
		.setDescription('Manage this server’s economy')
		.setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
		.addSubcommand(command => command
			.setName('set-balance')
			.setDescription('Set a member’s balance')
			.addUserOption(option => option.setName('user').setDescription('Member').setRequired(true))
			.addIntegerOption(option => option.setName('amount').setDescription('New balance').setMinValue(0).setRequired(true)))
		.addSubcommand(command => command
			.setName('add-money')
			.setDescription('Add money to a member’s balance')
			.addUserOption(option => option.setName('user').setDescription('Member').setRequired(true))
			.addIntegerOption(option => option.setName('amount').setDescription('Amount to add').setMinValue(1).setRequired(true)))
		.addSubcommand(command => command
			.setName('remove-money')
			.setDescription('Remove money from a member’s balance')
			.addUserOption(option => option.setName('user').setDescription('Member').setRequired(true))
			.addIntegerOption(option => option.setName('amount').setDescription('Amount to remove').setMinValue(1).setRequired(true)))
		.addSubcommand(command => command
			.setName('config')
			.setDescription('View or update this server’s economy settings')
			.addStringOption(option => option.setName('currency').setDescription('First currency label (optional)'))
			.addStringOption(option => option.setName('currency-2').setDescription('Second currency label (optional)'))
			.addStringOption(option => option.setName('currency-3').setDescription('Third currency label (optional)'))
			.addIntegerOption(option => option.setName('starting-balance').setDescription('Default balance (optional)').setMinValue(0)))
		.addSubcommand(command => command
			.setName('create-account')
			.setDescription('Create an economy account for a member')
			.addUserOption(option => option.setName('user').setDescription('Member').setRequired(true)))
		.addSubcommand(command => command
			.setName('shop-add')
			.setDescription('Add an item or temporary role to this server’s shop')
			.addStringOption(option => option.setName('item-id').setDescription('Unique item ID').setRequired(true).setMaxLength(50))
			.addStringOption(option => option.setName('name').setDescription('Item name').setRequired(true).setMaxLength(100))
			.addIntegerOption(option => option.setName('price').setDescription('Price in Panda Tokens').setRequired(true).setMinValue(1).setMaxValue(2147483647))
			.addStringOption(option => option.setName('type').setDescription('What the purchase provides').setRequired(true)
				.addChoices({ name: 'Inventory item', value: 'item' }, { name: 'Temporary role', value: 'role' }))
			.addStringOption(option => option.setName('description').setDescription('Shop description').setMaxLength(300))
			.addIntegerOption(option => option.setName('stock').setDescription('Available quantity; omit for unlimited stock').setMinValue(0).setMaxValue(2147483647))
			.addIntegerOption(option => option.setName('sell-price').setDescription('Optional resale price per item').setMinValue(0).setMaxValue(2147483647))
			.addRoleOption(option => option.setName('role').setDescription('Role granted for a limited time'))
			.addIntegerOption(option => option.setName('duration-hours').setDescription('Temporary role duration in hours').setMinValue(1).setMaxValue(87600)))
		.addSubcommand(command => command
			.setName('shop-remove')
			.setDescription('Remove an item from this server’s shop')
			.addStringOption(option => option.setName('item-id').setDescription('Unique item ID').setRequired(true).setMaxLength(50)))
		.addSubcommand(command => command
			.setName('shop-price')
			.setDescription('Set an item’s price in Panda Tokens')
			.addStringOption(option => option.setName('item-id').setDescription('Unique item ID').setRequired(true).setMaxLength(50))
			.addIntegerOption(option => option.setName('price').setDescription('Price in Panda Tokens').setRequired(true).setMinValue(1).setMaxValue(2147483647)))
		.addSubcommand(command => command
			.setName('shop-stock')
			.setDescription('Set an item’s stock or make it unlimited')
			.addStringOption(option => option.setName('item-id').setDescription('Unique item ID').setRequired(true).setMaxLength(50))
			.addIntegerOption(option => option.setName('stock').setDescription('Available quantity; zero means sold out').setMinValue(0).setMaxValue(2147483647))
			.addBooleanOption(option => option.setName('unlimited').setDescription('Set true for unlimited stock')))
		.addSubcommand(command => command
			.setName('shop-edit')
			.setDescription('Edit an item’s name, description, type, or resale price')
			.addStringOption(option => option.setName('item-id').setDescription('Unique item ID').setRequired(true).setMaxLength(50))
			.addStringOption(option => option.setName('name').setDescription('New item name').setMaxLength(100))
			.addStringOption(option => option.setName('description').setDescription('New shop description').setMaxLength(300))
			.addStringOption(option => option.setName('type').setDescription('Purchase type')
				.addChoices({ name: 'Inventory item', value: 'item' }, { name: 'Temporary role', value: 'role' }))
			.addIntegerOption(option => option.setName('sell-price').setDescription('Resale price per item').setMinValue(0).setMaxValue(2147483647))
			.addRoleOption(option => option.setName('role').setDescription('Role granted for a limited time'))
			.addIntegerOption(option => option.setName('duration-hours').setDescription('Temporary role duration in hours').setMinValue(1).setMaxValue(87600)))
		.addSubcommand(command => command
			.setName('reset')
			.setDescription('Reset one member or all balances')
			.addUserOption(option => option.setName('user').setDescription('Omit to reset all members'))),

	async execute(interaction) {
		if (!interaction.deferred && !interaction.replied) {
			try {
				await interaction.deferReply({ flags: MessageFlags.Ephemeral });
			} catch (error) {
				// An expired interaction token cannot be acknowledged or replied to.
				if (error.code === 10062) return;
				// Another handler may have acknowledged the interaction in the meantime.
				if (error.code === 40060) {
					interaction.deferred = true;
				} else {
					throw error;
				}
			}
		}
		const Economy = await getEconomyModel(interaction.client);
		if (!Economy) {
			return interaction.editReply({ content: 'The economy database model is not initialized. Check the economy model export and database setup.' });
		}
		if (!interaction.inGuild()) {
			return interaction.editReply({ content: 'This command can only be used in a server.' });
		}
		if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
			return interaction.editReply({ content: 'Administrator permission is required.' });
		}

		const guildId = interaction.guildId;
		const subcommand = interaction.options.getSubcommand();

		if (subcommand.startsWith('shop-')) {
			return executeShopManagement(interaction, subcommand, guildId);
		}

		if (subcommand === 'config') {
			const currencies = [
				interaction.options.getString('currency')?.trim(),
				interaction.options.getString('currency-2')?.trim(),
				interaction.options.getString('currency-3')?.trim(),
			];
			const startingBalance = interaction.options.getInteger('starting-balance');
			const [config] = await Economy.findOrCreate({
				where: { guildId, userId: CONFIG_USER_ID },
				defaults: { balance: 0, currency: 'coins', startingBalance: 0 },
			});
			const configuredCurrencies = (config.currency || 'coins').split(',').map(value => value.trim()).slice(0, 3);
			let currenciesUpdated = false;
			for (const [index, currency] of currencies.entries()) {
				if (currency) {
					configuredCurrencies[index] = currency.replace(/,/g, '').slice(0, 20);
					currenciesUpdated = true;
				}
			}
			if (currenciesUpdated) config.currency = configuredCurrencies.join(', ');
			if (startingBalance !== null) config.startingBalance = startingBalance;
			await config.save();
			return interaction.editReply({
				content: `Currencies: **${config.currency}** | Starting balance: **${config.startingBalance}**${currenciesUpdated || startingBalance !== null ? ' (updated)' : ''}`,
			});
		}

		if (subcommand === 'create-account') {
			const user = interaction.options.getUser('user');
			const [config] = await Economy.findOrCreate({
				where: { guildId, userId: CONFIG_USER_ID },
				defaults: { balance: 0, currency: 'coins', startingBalance: 0 },
			});
			const [account, created] = await Economy.findOrCreate({
				where: { guildId, userId: user.id },
				defaults: {
					balance: config.startingBalance,
					currency: config.currency,
					startingBalance: config.startingBalance,
				},
			});
			return interaction.editReply({
				content: created
					? `Created an economy account for ${user.username} with **${account.balance} ${config.currency}**.`
					: `${user.username} already has an economy account with **${account.balance} ${account.currency}**.`,
			});
		}

		if (subcommand === 'reset') {
			const user = interaction.options.getUser('user');
			if (user) {
				await Economy.destroy({ where: { guildId, userId: user.id } });
				return interaction.editReply({ content: `Reset ${user.username}’s balance.` });
			}
			await Economy.destroy({ where: { guildId, userId: { [require('sequelize').Op.ne]: CONFIG_USER_ID } } });
			return interaction.editReply({ content: 'Reset all balances for this server.' });
		}

		const user = interaction.options.getUser('user');
		const amount = interaction.options.getInteger('amount');
		const [config] = await Economy.findOrCreate({
			where: { guildId, userId: CONFIG_USER_ID },
			defaults: { balance: 0, currency: 'coins', startingBalance: 0 },
		});
		const [account] = await Economy.findOrCreate({
			where: { guildId, userId: user.id },
			defaults: { balance: config.startingBalance, currency: config.currency, startingBalance: config.startingBalance },
		});
		const currentBalance = Number(account.balance);
		if (!Number.isSafeInteger(currentBalance) || currentBalance < 0) {
			return interaction.editReply({ content: 'This member’s stored balance is invalid.' });
		}
		const balance = subcommand === 'set-balance'
			? amount
			: subcommand === 'add-money'
				? currentBalance + amount
				: Math.max(0, currentBalance - amount);
		if (!Number.isSafeInteger(balance)) {
			return interaction.editReply({ content: 'That amount would exceed the supported balance limit.' });
		}

		account.balance = balance;
		await account.save();
		return interaction.editReply({
			content: `${user.username}’s balance is now **${balance} ${config.currency}**.`,
		});
	},
};
