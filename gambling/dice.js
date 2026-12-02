const { MessageFlags, SlashCommandBuilder } = require("discord.js");
const models = require("../../models");
const Economy = models.Economy || models.sequelize.models.Economy;

const PAYOUT_MULTIPLIERS = {
	1: 1.5,
	2: 2,
	3: 3,
	4: 5,
	5: 10,
};

module.exports = {
	data: new SlashCommandBuilder()
		.setName("dice")
		.setDescription("Bet Silver Bamboos on a roll of two dice.")
		.addIntegerOption((option) => option
			.setName("bet")
			.setDescription("The number of Silver Bamboos to wager.")
			.setMinValue(1)
			.setRequired(true))
		.addStringOption((option) => option
			.setName("choice")
			.setDescription("Predict whether the total will be over or under 7.")
			.addChoices(
				{ name: "Over 7", value: "over" },
				{ name: "Under 7", value: "under" },
			)
			.setRequired(true)),
	deferReplyOptions: { flags: MessageFlags.Ephemeral },
	name: "dice",
	description: "Bet Silver Bamboos on a roll of two dice.",
	usage: "<bet> <over|under>",

	async execute(message, args) {
		const isInteraction = typeof message.isChatInputCommand === "function" && message.isChatInputCommand();
		const author = isInteraction ? message.user : message.author;
		const reply = (content) => {
			if (!isInteraction) return message.reply(content);
			if (message.deferred || message.replied) return message.editReply({ content });
			return message.reply({ content, flags: MessageFlags.Ephemeral });
		};

		if (isInteraction && !message.deferred && !message.replied) {
			await message.deferReply({ flags: MessageFlags.Ephemeral });
		}

		const bet = Number(isInteraction ? message.options.getInteger("bet") : args?.[0]);
		const choice = String(isInteraction ? message.options.getString("choice") : args?.[1] || "").toLowerCase();

		if (!Number.isSafeInteger(bet) || bet <= 0) {
			return reply("Enter a positive whole-number bet in Silver Bamboos.");
		}
		if (!["over", "under"].includes(choice)) {
			return reply("Choose `over` or `under` 7. Usage: `dice <bet> <over|under>`.");
		}
		if (!Economy || typeof Economy.findOne !== "function") {
			return reply("The economy system is unavailable right now.");
		}

		try {
			const result = await Economy.sequelize.transaction(async (transaction) => {
				const account = await Economy.findOne({
					where: { guildId: message.guildId || message.guild?.id || "global", userId: author.id },
					transaction,
					lock: transaction.LOCK.UPDATE,
				});

				if (!account) return { error: "No economy account was found." };

				const balance = Number(account.silverBamboos);
				if (!Number.isFinite(balance)) {
					throw new Error("The economy account has an invalid Silver Bamboos balance.");
				}
				if (balance < bet) return { error: "You don't have enough Silver Bamboos for that bet." };

				const die1 = Math.floor(Math.random() * 6) + 1;
				const die2 = Math.floor(Math.random() * 6) + 1;
				const total = die1 + die2;

				if (total === 7) {
					account.silverBamboos = balance;
					await account.save({ transaction });
					return { die1, die2, total, tie: true, balance };
				}

				const won = choice === "over" ? total > 7 : total < 7;
				const payout = won ? Math.floor(bet * PAYOUT_MULTIPLIERS[Math.abs(total - 7)]) : 0;
				account.silverBamboos = balance - bet + payout;
				await account.save({ transaction });

				return {
					die1,
					die2,
					total,
					won,
					payout,
					multiplier: won ? PAYOUT_MULTIPLIERS[Math.abs(total - 7)] : 0,
					balance: account.silverBamboos,
				};
			});

			if (result.error) return reply(result.error);
			if (result.tie) {
				return reply(`🎲 ${result.die1} + ${result.die2} = 7. It's a push; your bet was returned. Balance: **${result.balance} Silver Bamboos**.`);
			}

			const outcome = result.won
				? `You won **${result.payout} Silver Bamboos** (${result.multiplier}× payout)!`
				: `You lost **${bet} Silver Bamboos**.`;
			return reply(`🎲 ${result.die1} + ${result.die2} = **${result.total}**. ${outcome} Balance: **${result.balance} Silver Bamboos**.`);
		} catch (error) {
			console.error("Dice command error:", error);
			return reply("The dice game couldn't be completed. Please try again later.");
		}
	},
};
