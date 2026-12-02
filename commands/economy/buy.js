const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { sequelize, Economy, ShopItem, RolePurchase } = require('../../models');

const MAX_INTEGER_BALANCE = 2_147_483_647;

function normalizeInventory(value) {
	if (!Array.isArray(value)) return value && typeof value === 'object' ? { ...value } : {};

	return value.reduce((inventory, entry, index) => {
		const item = typeof entry === 'string' ? { name: entry, quantity: 1 } : entry;
		const key = item?.itemId || item?.name || `legacy-${index}`;
		inventory[key] = {
			...item,
			name: item?.name || key,
			quantity: Number(item?.quantity ?? item?.amount ?? 1),
		};
		return inventory;
	}, {});
}

module.exports = {
	deferReplyOptions: { flags: MessageFlags.Ephemeral },
	data: new SlashCommandBuilder()
		.setName('buy')
		.setDescription('Purchase an item or temporary role from the shop.')
		.addStringOption(option =>
			option
				.setName('item_id')
				.setDescription('The ID of the item to purchase.')
				.setRequired(true)
				.setMaxLength(50),
		)
		.addIntegerOption(option =>
			option
				.setName('quantity')
				.setDescription('Number of items to purchase (defaults to 1).')
				.setMinValue(1)
				.setMaxValue(100)
				.setRequired(false),
		),

	async execute(interaction) {
		try {
			if (!interaction.deferred && !interaction.replied) {
				await interaction.deferReply({ flags: MessageFlags.Ephemeral });
			}
			if (!interaction.inGuild()) {
				return interaction.editReply('This command can only be used in a server.');
			}

			const guildId = interaction.guildId;
			const userId = interaction.user.id;
			const itemId = interaction.options.getString('item_id').trim().toLowerCase();
			const quantity = interaction.options.getInteger('quantity') ?? 1;
			const preview = await ShopItem.findOne({ where: { guildId, itemId } });
			if (!preview) {
				return interaction.editReply('That item is not available in this server’s shop.');
			}
			if (preview.type === 'role' && quantity !== 1) {
				return interaction.editReply('Temporary roles can only be purchased one at a time.');
			}

			let role;
			let member;
			if (preview.type === 'role') {
				role = await interaction.guild.roles.fetch(preview.roleId);
				if (!role || !role.editable) {
					return interaction.editReply('The configured role is unavailable or cannot be assigned by the bot.');
				}
				member = await interaction.guild.members.fetch(userId);
			}

			const result = await sequelize.transaction(async transaction => {
				const item = await ShopItem.findOne({
					where: { guildId, itemId },
					transaction,
					lock: transaction.LOCK.UPDATE,
				});
				if (!item) return { error: 'That item is no longer available.' };
				if (item.type !== preview.type || item.roleId !== preview.roleId) {
					return { error: 'That shop item changed while you were purchasing it. Please try again.' };
				}
				if (item.type === 'role' && quantity !== 1) {
					return { error: 'Temporary roles can only be purchased one at a time.' };
				}
				if (item.stock !== null && item.stock < quantity) {
					return { error: 'There is not enough stock available for that purchase.' };
				}

				const total = Number(item.price) * quantity;
				if (!Number.isSafeInteger(total) || total < 1 || total > MAX_INTEGER_BALANCE) {
					return { error: 'The total price is outside the supported balance range.' };
				}

				const [account] = await Economy.findOrCreate({
					where: { guildId, userId },
					defaults: { guildId, userId },
					transaction,
				});
				const tokens = Number(account.tokens);
				if (!Number.isSafeInteger(tokens) || tokens < 0) {
					return { error: 'Your stored Panda Tokens balance is invalid.' };
				}
				if (tokens < total) {
					return { error: `You need ${total.toLocaleString()} Panda Tokens but only have ${tokens.toLocaleString()}.` };
				}

				account.tokens = tokens - total;
				let rolePurchase;
				if (item.type === 'item') {
					const inventory = normalizeInventory(account.inventory);
					const existing = inventory[item.itemId];
					const currentQuantity = Number(
						typeof existing === 'number' ? existing : existing?.quantity ?? existing?.amount ?? 0
					);
					if (!Number.isSafeInteger(currentQuantity) || currentQuantity < 0
						|| currentQuantity + quantity > MAX_INTEGER_BALANCE) {
						return { error: 'Your inventory quantity is outside the supported range.' };
					}
					inventory[item.itemId] = {
						...(existing && typeof existing === 'object' ? existing : {}),
						name: item.name,
						quantity: currentQuantity + quantity,
						price: item.price,
						sellPrice: item.sellPrice,
					};
					account.inventory = inventory;
				} else {
					const expiresAt = new Date(Date.now() + item.durationHours * 60 * 60 * 1000);
					rolePurchase = await RolePurchase.create({
						guildId,
						userId,
						itemId,
						roleId: item.roleId,
						expiresAt,
					}, { transaction });
				}

				const limitedStock = item.stock !== null;
				if (limitedStock) item.stock -= quantity;
				await account.save({ transaction });
				if (limitedStock) await item.save({ transaction });

				return {
					itemName: item.name,
					total,
					type: item.type,
					durationHours: item.durationHours,
					rolePurchaseId: rolePurchase?.id,
					limitedStock,
				};
			});

			if (result.error) return interaction.editReply(result.error);

			if (result.type === 'role') {
				try {
					await member.roles.add(role, `Purchased ${result.itemName} from the server shop`);
				} catch (roleError) {
					console.error('Failed to grant a purchased shop role:', roleError);
					try {
						await sequelize.transaction(async transaction => {
							const account = await Economy.findOne({
								where: { guildId, userId },
								transaction,
								lock: transaction.LOCK.UPDATE,
							});
							if (!account) throw new Error('The buyer account disappeared before refund.');
							const refundedBalance = Number(account.tokens) + result.total;
							if (!Number.isSafeInteger(refundedBalance) || refundedBalance > MAX_INTEGER_BALANCE) {
								throw new Error('The automatic purchase refund would exceed the supported balance.');
							}
							account.tokens = refundedBalance;
							await account.save({ transaction });

							await RolePurchase.destroy({
								where: { id: result.rolePurchaseId },
								transaction,
							});
							if (result.limitedStock) {
								const item = await ShopItem.findOne({
									where: { guildId, itemId },
									transaction,
									lock: transaction.LOCK.UPDATE,
								});
								if (item && item.stock !== null) {
									item.stock += 1;
									await item.save({ transaction });
								}
							}
						});
					} catch (refundError) {
						console.error('Failed to refund a shop role purchase:', refundError);
						return interaction.editReply('The role could not be granted and the refund failed. Please contact a server administrator.');
					}
					return interaction.editReply('The role could not be granted. Your Panda Tokens were refunded.');
				}

				return interaction.editReply(
					`Purchased **${result.itemName}** for **${result.total.toLocaleString()} Panda Tokens**. The role expires in ${result.durationHours} hour(s).`
				);
			}

			return interaction.editReply(
				`Purchased **${quantity} × ${result.itemName}** for **${result.total.toLocaleString()} Panda Tokens**.`
			);
		} catch (error) {
			console.error('Failed to process /buy:', error);
			if (error.code === 10062) return;
			if (interaction.deferred || interaction.replied) {
				return interaction.editReply('Unable to complete the purchase. Please try again.');
			}
			return interaction.reply({
				content: 'Unable to complete the purchase. Please try again.',
				flags: MessageFlags.Ephemeral,
			});
		}
	},
};
