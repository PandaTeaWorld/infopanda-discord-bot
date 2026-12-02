const Economy = require("../../models/economy");
const { SlashCommandBuilder } = require("discord.js");

const SYMBOLS = ["🍒", "🍋", "🍇", "🔔", "💎"];
const MULTIPLIERS = { "🍒": 2, "🍋": 3, "🍇": 4, "🔔": 5, "💎": 10 };

module.exports = {
	data: new SlashCommandBuilder()
		.setName("slots")
		.setDescription("Spin three reels and wager Silver Bamboos.")
		.addIntegerOption((option) =>
			option
				.setName("bet")
				.setDescription("The number of Silver Bamboos to wager.")
				.setRequired(true)
				.setMinValue(1)
		),
	name: "slots",
	description: "Spin three reels and wager Silver Bamboos.",
	usage: "<bet>",

	async execute(message, args = []) {
		const bet = message.options?.getInteger("bet") ?? Number(args[0]);
		if (!Number.isSafeInteger(bet) || bet <= 0) {
			return message.reply("Enter a positive whole-number bet.");
		}

		const transaction = await Economy.sequelize.transaction();
		try {
			const account = await Economy.findOne({
				where: {
					guildId: message.guildId || 'global',
					userId: message.author?.id ?? message.user.id,
				},
				transaction,
				lock: transaction.LOCK.UPDATE,
			});

			if (!account) {
				await transaction.rollback();
				return message.reply("You don't have an economy account yet.");
			}
			if (account.silverBamboos < bet) {
				await transaction.rollback();
				return message.reply("You don't have enough Silver Bamboos for that bet.");
			}

			const reels = Array.from(
				{ length: 3 },
				() => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]
			);
			const won = reels.every((symbol) => symbol === reels[0]);
			const payout = won ? bet * MULTIPLIERS[reels[0]] : 0;

			account.silverBamboos = account.silverBamboos - bet + payout;
			await account.save({ transaction });
			await transaction.commit();

			const result = reels.join(" | ");
			return won
				? message.reply(`${result}\nYou won **${payout} Silver Bamboos** (${MULTIPLIERS[reels[0]]}x)!`)
				: message.reply(`${result}\nNo match—you lost **${bet} Silver Bamboos**.`);
		} catch (error) {
			if (!transaction.finished) await transaction.rollback();
			console.error("Slots command error:", error);
			return message.reply("The slot machine couldn't run. Please try again.");
		}
	},
};
