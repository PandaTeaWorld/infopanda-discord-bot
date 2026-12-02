const Economy = require("../../models/economy.js");
const { SlashCommandBuilder } = require("discord.js");

module.exports = {
	data: new SlashCommandBuilder()
		.setName("deposit")
		.setDescription("Move funds from your wallet into your bank.")
		.addStringOption((option) =>
			option
				.setName("amount")
				.setDescription("The amount to deposit, or all.")
				.setRequired(true),
		),
	name: "deposit",
	description: "Move funds from your wallet into your bank.",
	usage: "deposit <amount|all>",

	async execute(message, args) {
		const isInteraction = typeof message.isChatInputCommand === "function" && message.isChatInputCommand();

		if (isInteraction && !message.deferred && !message.replied) {
			try {
				await message.deferReply();
			} catch (error) {
				if (error.code === 10062) return;
				console.error("Could not acknowledge deposit interaction:", error);
				return;
			}
		}
		const reply = (content) => isInteraction ? message.editReply(content) : message.reply(content);

		const userId = message.user?.id ?? message.author?.id;
		const guildId = message.guildId || 'global';
		const input = isInteraction ? message.options.getString("amount") : args?.[0];

		if (!input) {
			return reply("Specify an amount to deposit, or use `all`.");
		}

		const depositAll = input.toLowerCase() === "all";
		if (!depositAll && (!/^\d+$/.test(input) || !Number.isSafeInteger(Number(input)) || Number(input) < 1)) {
			return reply("Enter a positive whole-number amount, or use `all`.");
		}

		try {
			const updateAccount = async (transaction) => {
				const [account] = await Economy.findOrCreate({
					where: { guildId, userId },
					defaults: { guildId, userId, wallet: 0, bank: 0 },
					transaction,
				});

				if (transaction) {
					await account.reload({ transaction, lock: transaction.LOCK.UPDATE });
				} else {
					await account.reload();
				}

				const wallet = Number(account.wallet) || 0;
				const bank = Number(account.bank) || 0;
				const amount = depositAll ? wallet : Number(input);

				if (amount < 1) return { error: "Your wallet has no panda tokens to deposit." };
				if (amount > wallet) return { error: "You don't have enough panda tokens in your wallet." };

				account.wallet = wallet - amount;
				account.bank = bank + amount;
				await account.save({ transaction });

				return { amount };
			};
			const result = Economy.sequelize?.transaction
				? await Economy.sequelize.transaction(updateAccount)
				: await updateAccount();

			if (result.error) return reply(result.error);
			return reply(`Deposited **${result.amount.toLocaleString()}** panda tokens into your bank.`);
		} catch (error) {
			console.error("Deposit command failed:", error);
			return reply("The deposit could not be completed. Please try again.");
		}
	},
};
