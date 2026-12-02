const { SlashCommandBuilder, MessageFlags } = require("discord.js");
const Economy = require("../../models/economy.js");

module.exports = {
	data: new SlashCommandBuilder()
		.setName("coinflip")
		.setDescription("Bet Silver Bamboos on a coin flip for a chance to double your bet.")
		.addIntegerOption((option) =>
			option
				.setName("bet")
				.setDescription("Silver Bamboos to wager")
				.setMinValue(1)
				.setRequired(true)
		)
		.addStringOption((option) =>
			option
				.setName("side")
				.setDescription("Choose heads or tails")
				.setRequired(true)
				.addChoices(
					{ name: "Heads", value: "heads" },
					{ name: "Tails", value: "tails" }
				)
		),
	// Command loaders that support aliases can register this as /cf too.
	aliases: ["cf"],

	async execute(interaction) {
		const bet = interaction.options.getInteger("bet", true);
		const choice = interaction.options.getString("side", true);

		try {
			if (!interaction.deferred && !interaction.replied) {
				await interaction.deferReply({ flags: MessageFlags.Ephemeral });
			}
			const account = await Economy.findOne({
				where: { guildId: interaction.guildId || 'global', userId: interaction.user.id },
			});

			if (!account) {
				return interaction.editReply("You do not have an economy account yet.");
			}

			const silverBamboos = Number(account.silverBamboos);
			if (!Number.isFinite(silverBamboos) || silverBamboos < bet) {
				return interaction.editReply("You do not have enough Silver Bamboos for that bet.");
			}

			const result = Math.random() < 0.5 ? "heads" : "tails";
			const won = choice === result;
			account.silverBamboos = silverBamboos + (won ? bet : -bet);
			await account.save();

			return interaction.editReply(
				`It landed **${result}**. ${won ? `You won **${bet} Silver Bamboos**!` : `You lost **${bet} Silver Bamboos**.`} You now have **${account.silverBamboos} Silver Bamboos**.`
			);
		} catch (error) {
			console.error("Coinflip command failed:", error);
			if (error.code === 10062) return;
			if (interaction.deferred || interaction.replied) {
				return interaction.editReply("The coin flip could not be completed. Please try again later.");
			}
			return interaction.reply({ content: "The coin flip could not be completed. Please try again later.", flags: MessageFlags.Ephemeral });
		}
	},
};
