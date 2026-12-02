const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	MessageFlags,
	SlashCommandBuilder,
} = require("discord.js");
const models = require("../../models");
const Economy = models.Economy || models.sequelize.models.Economy;

function makeDeck() {
	const suits = ["♠", "♥", "♦", "♣"];
	const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
	const deck = suits.flatMap((suit) => ranks.map((rank) => ({
		rank,
		suit,
		value: rank === "A" ? 11 : ["J", "Q", "K"].includes(rank) ? 10 : Number(rank),
	})));
	for (let i = deck.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[deck[i], deck[j]] = [deck[j], deck[i]];
	}
	return deck;
}

function handValue(hand) {
	let total = hand.reduce((sum, card) => sum + card.value, 0);
	let aces = hand.filter((card) => card.rank === "A").length;
	while (total > 21 && aces > 0) {
		total -= 10;
		aces--;
	}
	return total;
}

function displayHand(hand) {
	return hand.map((card) => `${card.rank}${card.suit}`).join("  ");
}

function makeButtons(id, disabled = false, canDouble = true) {
	return new ActionRowBuilder().addComponents(
		new ButtonBuilder().setCustomId(`${id}:hit`).setLabel("Hit").setStyle(ButtonStyle.Primary).setDisabled(disabled),
		new ButtonBuilder().setCustomId(`${id}:stand`).setLabel("Stand").setStyle(ButtonStyle.Secondary).setDisabled(disabled),
		new ButtonBuilder().setCustomId(`${id}:double`).setLabel("Double Down").setStyle(ButtonStyle.Success).setDisabled(disabled || !canDouble),
	);
}

function gameEmbed(player, dealer, revealDealer, wager, note) {
	const dealerCards = revealDealer
		? `${displayHand(dealer)}  **(${handValue(dealer)})**`
		: `${dealer[0].rank}${dealer[0].suit}  🂠`;
	return new EmbedBuilder()
		.setColor(0x2ecc71)
		.setTitle("Blackjack")
		.setDescription(note || "Choose an action.")
		.addFields(
			{ name: "Your hand", value: `${displayHand(player)}  **(${handValue(player)})**`, inline: true },
			{ name: "Dealer", value: dealerCards, inline: true },
			{ name: "Wager", value: `${wager} Silver Bamboos`, inline: false },
		);
}

module.exports = {
	name: "blackjack",
	data: new SlashCommandBuilder()
		.setName("blackjack")
		.setDescription("Play blackjack using Silver Bamboos for bets and winnings.")
		.addIntegerOption((option) => option
			.setName("bet")
			.setDescription("The number of Silver Bamboos to wager.")
			.setMinValue(1)
			.setRequired(true)),
	deferReplyOptions: { flags: MessageFlags.Ephemeral },
	description: "Play blackjack using Silver Bamboos for bets and winnings.",
	usage: "blackjack <bet>",

	async execute(context, args) {
		const isInteraction = typeof context.isChatInputCommand === "function" && context.isChatInputCommand();
		const author = isInteraction ? context.user : context.author;
		const reply = async (payload) => {
			if (!isInteraction) return context.reply(payload);
			const response = typeof payload === "string"
				? { content: payload, flags: MessageFlags.Ephemeral }
				: payload;
			if (context.deferred) return context.editReply(response);
			if (context.replied) return context.followUp({ ...response, flags: MessageFlags.Ephemeral });
			await context.reply({ ...response, flags: MessageFlags.Ephemeral });
			return context.fetchReply();
		};
		if (isInteraction && !context.deferred && !context.replied) {
			await context.deferReply({ flags: MessageFlags.Ephemeral });
		}

		const bet = Number(isInteraction ? context.options.getInteger("bet") : args?.[0]);
		if (!Number.isSafeInteger(bet) || bet <= 0) {
			return reply("Enter a positive whole-number bet. Usage: `blackjack <bet>`");
		}
		if (!Economy || typeof Economy.findOne !== "function") {
			return reply("The economy model could not be loaded.");
		}

		const guildId = context.guildId || context.guild?.id || "global";
		const account = await Economy.findOne({
			where: { guildId, userId: author.id },
		});
		if (!account || account.silverBamboos == null) {
			return reply("Your Silver Bamboos account could not be found.");
		}
		if (!Number.isSafeInteger(Number(account.silverBamboos)) || Number(account.silverBamboos) < bet) {
			return reply("You don't have enough Silver Bamboos for that bet.");
		}

		const changeBalance = async (amount) => {
			account.silverBamboos = Number(account.silverBamboos) + amount;
			await account.save();
		};
		await changeBalance(-bet);

		const deck = makeDeck();
		const player = [deck.pop(), deck.pop()];
		const dealer = [deck.pop(), deck.pop()];
		let wager = bet;
		let settled = false;
		const gameId = `${context.id}-${author.id}`;

		const settle = async (outcome, payout = 0) => {
			if (settled) return outcome;
			settled = true;
			if (payout) await changeBalance(payout);
			return `${outcome}${payout ? ` You received **${payout} Silver Bamboos**.` : ""}`;
		};

		let sent;
		try {
			sent = await reply({
				embeds: [gameEmbed(player, dealer, false, wager)],
				components: [makeButtons(gameId, false, Number(account.silverBamboos) >= wager)],
			});
		} catch (error) {
			await changeBalance(bet);
			throw error;
		}

		if (handValue(player) === 21 || handValue(dealer) === 21) {
			let note;
			if (handValue(player) === 21 && handValue(dealer) === 21) {
				note = await settle("Push: both hands have blackjack.", wager);
			} else if (handValue(player) === 21) {
				note = await settle("Blackjack! You win.", wager + Math.floor(wager * 1.5));
			} else {
				note = await settle("The dealer has blackjack. You lose.");
			}
			return sent.edit({
				embeds: [gameEmbed(player, dealer, true, wager, note)],
				components: [makeButtons(gameId, true)],
			});
		}

		const collector = sent.createMessageComponentCollector({
			time: 120_000,
			filter: (interaction) => interaction.customId.startsWith(`${gameId}:`),
		});

		const finish = async (interaction) => {
			while (handValue(dealer) < 17) dealer.push(deck.pop());
			const playerTotal = handValue(player);
			const dealerTotal = handValue(dealer);
			let outcome;
			let payout = 0;
			if (playerTotal > 21) outcome = "You busted. You lose.";
			else if (dealerTotal > 21 || playerTotal > dealerTotal) {
				outcome = "You win!";
				payout = wager * 2;
			} else if (playerTotal === dealerTotal) {
				outcome = "Push: your bet is returned.";
				payout = wager;
			} else outcome = "The dealer wins.";

			const note = await settle(outcome, payout);
			collector.stop("finished");
			await interaction.update({
				embeds: [gameEmbed(player, dealer, true, wager, note)],
				components: [makeButtons(gameId, true)],
			});
		};

		collector.on("collect", async (interaction) => {
			if (interaction.user.id !== author.id) {
				return interaction.reply({ content: "This is not your blackjack game.", flags: MessageFlags.Ephemeral });
			}

			const action = interaction.customId.slice(gameId.length + 1);
			if (action === "hit") {
				player.push(deck.pop());
				if (handValue(player) >= 21) return finish(interaction);
				return interaction.update({
					embeds: [gameEmbed(player, dealer, false, wager)],
					components: [makeButtons(gameId, false, Number(account.silverBamboos) >= wager)],
				});
			}

			if (action === "double") {
				if (player.length !== 2 || Number(account.silverBamboos) < wager) {
					return interaction.reply({ content: "You can't double down now.", flags: MessageFlags.Ephemeral });
				}
				await changeBalance(-wager);
				wager *= 2;
				player.push(deck.pop());
				return finish(interaction);
			}

			if (action === "stand") return finish(interaction);
		});

		collector.on("end", async (_collected, reason) => {
			if (reason === "finished" || settled) return;
			while (handValue(dealer) < 17) dealer.push(deck.pop());
			const playerTotal = handValue(player);
			const dealerTotal = handValue(dealer);
			let outcome;
			let payout = 0;
			if (playerTotal > 21) outcome = "You busted. You lose.";
			else if (dealerTotal > 21 || playerTotal > dealerTotal) {
				outcome = "You win!";
				payout = wager * 2;
			} else if (playerTotal === dealerTotal) {
				outcome = "Push: your bet is returned.";
				payout = wager;
			} else outcome = "The dealer wins.";
			const note = await settle(`Time ran out. ${outcome}`, payout);
			await sent.edit({
				embeds: [gameEmbed(player, dealer, true, wager, note)],
				components: [makeButtons(gameId, true)],
			}).catch(() => {});
		});
	},
};
