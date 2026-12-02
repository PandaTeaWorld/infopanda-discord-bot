const MESSAGES_PER_VOICE_HOUR = 60;
const XP_PER_LEVEL = 100;
const LEADERBOARD_SIZE = 10;

async function getGuildStats(client, guildId) {
	const source = client.levelingStats;

	if (source) {
		if (typeof source.getLeaderboard === "function") {
			return source.getLeaderboard(guildId);
		}
		if (typeof source === "function") {
			return source(guildId);
		}
		if (Array.isArray(source)) {
			return source.filter((entry) => String(entry.guildId) === guildId);
		}
		if (source instanceof Map) {
			return [...source.values()].filter((entry) => String(entry.guildId) === guildId);
		}
		if (typeof source.find === "function") {
			const result = source.find({ guildId });
			if (result && typeof result.toArray === "function") return result.toArray();
			if (result && typeof result.exec === "function") return result.exec();
			return result;
		}
	}

	if (client.db && typeof client.db.collection === "function") {
		return client.db.collection("leveling").find({ guildId }).toArray();
	}

	throw new Error("No leveling stats source is configured.");
}

module.exports = {
	data: {
		name: "leaderboard",
		description: "Show the server's message and voice activity leaderboard.",
		toJSON() {
			return {
				name: this.name,
				description: this.description,
			};
		},
	},
	name: "leaderboard",
	aliases: ["lb"],
	description: "Show the server's message and voice activity leaderboard.",

	async execute(message, args, client) {
		if (!message.guild) {
			return message.channel.send("The leaderboard can only be used in a server.");
		}

		try {
			const guildId = message.guild.id;
			const stats = await getGuildStats(client, guildId);
			const entries = (Array.isArray(stats) ? stats : [])
				.map((entry) => {
					const messages = Math.max(0, Number(entry.messages) || 0);
					const voiceHours = Math.max(0, Number(entry.voiceHours) || 0);
					const xp = messages + voiceHours * MESSAGES_PER_VOICE_HOUR;
					return { ...entry, messages, voiceHours, xp, level: Math.floor(xp / XP_PER_LEVEL) + 1 };
				})
				.filter((entry) => entry.userId && (entry.messages > 0 || entry.voiceHours > 0))
				.sort((a, b) => b.xp - a.xp)
				.slice(0, LEADERBOARD_SIZE);

			if (!entries.length) {
				return message.channel.send("No leveling activity has been recorded yet.");
			}

			const lines = await Promise.all(entries.map(async (entry, index) => {
				const member = message.guild.members.cache.get(String(entry.userId));
				const username = member ? member.displayName : `<@${entry.userId}>`;
				return `**${index + 1}.** ${username} — Level ${entry.level} · ${entry.messages} messages · ${entry.voiceHours.toFixed(1)} voice hours`;
			}));

			return message.channel.send(`**${message.guild.name} Level Leaderboard**\n${lines.join("\n")}`);
		} catch (error) {
			console.error("Failed to load the leveling leaderboard:", error);
			return message.channel.send("The leaderboard is unavailable right now.");
		}
	},
};
