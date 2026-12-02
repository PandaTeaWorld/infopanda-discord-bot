const Economy = require("../../models/economy.js");
const { SlashCommandBuilder } = require("discord.js");

const getMemberEconomy = (userId, guildId) =>
	Economy.findOne({ where: { guildId, userId: String(userId) } });

const getValue = (user, fields) => {
	for (const field of fields) {
		const value = Number(user[field]);
		if (Number.isFinite(value)) return value;
	}
	return 0;
};

module.exports = {
	name: "top",
	aliases: ["leaderboard"],
	description: "Shows the users with the highest net worth.",
	data: new SlashCommandBuilder()
		.setName("top")
		.setDescription("Shows the users with the highest net worth."),

	async execute(message) {
		const isInteraction = typeof message.deferReply === "function" && typeof message.editReply === "function";
		let interactionAcknowledged = isInteraction && (message.deferred || message.replied);
		const respond = async (content) => {
			if (!isInteraction) return message.reply(content);

			try {
				if (interactionAcknowledged || message.deferred || message.replied) {
					interactionAcknowledged = true;
					return await message.editReply(content);
				}
				return await message.reply(content);
			} catch (error) {
				// Do not let the command dispatcher attempt a second initial response.
				if (error.code === 40060) interactionAcknowledged = true;
				// The interaction may have expired or already been acknowledged elsewhere.
				// Never propagate this response error and trigger a second reply in the dispatcher.
			}
		};

		try {
			// Acknowledge slash commands before database work can exceed Discord's response window.
			if (isInteraction && !message.deferred && !message.replied) {
				try {
					await message.deferReply();
					interactionAcknowledged = true;
				} catch (error) {
					if (error.code === 40060) {
						interactionAcknowledged = true;
					} else if (error.code === 10062) {
						return;
					} else {
						throw error;
					}
				}
			}

			const members = message.guild?.members;
			if (!members) throw new TypeError("The leaderboard can only be loaded in a server.");
			const memberList = members.cache.size ? [...members.cache.values()] : [...(await members.fetch()).values()];
			const guildId = message.guildId || message.guild.id;
			const users = (await Promise.all(memberList.map((member) => getMemberEconomy(member.id, guildId)))).filter(Boolean);
			const ranked = users
				.map((user) => {
					const wallet = getValue(user, ["wallet", "cash", "money"]);
					const bank = getValue(user, ["bank", "bankBalance"]);
					return {
						id: user.userId ?? user.userID ?? user.discordId ?? user.id,
						netWorth: wallet + bank,
					};
				})
				.filter((user) => user.id != null)
				.sort((a, b) => b.netWorth - a.netWorth)
				.slice(0, 10);

			if (!ranked.length) {
				return respond("There are no economy users to rank yet.");
			}

			const lines = ranked.map((user, index) => {
				const member = message.guild?.members.cache.get(String(user.id));
				const name = member?.displayName ?? `User ${user.id}`;
				return `**${index + 1}.** ${name} — **${user.netWorth.toLocaleString()} Panda tokens**`;
			});

			return respond({
				embeds: [
					{
						color: '#E94196',
						title: "Top Users by Net Worth",
						description: lines.join("\n"),
					},
				],
			});
		} catch (error) {
			console.error("Failed to fetch the economy leaderboard:", error);
			return respond("I couldn't load the leaderboard right now.");
		}
	},
};
