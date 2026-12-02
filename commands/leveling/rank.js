const activityByGuild = new Map();
const initializedClients = new WeakSet();

const MESSAGE_XP = 10;
const VOICE_XP_PER_HOUR = 300;

function guildUsers(guildId) {
	if (!activityByGuild.has(guildId)) activityByGuild.set(guildId, new Map());
	return activityByGuild.get(guildId);
}

function userActivity(guildId, userId) {
	const users = guildUsers(guildId);
	if (!users.has(userId)) users.set(userId, { messages: 0, voiceMs: 0 });
	return users.get(userId);
}

function trackedVoiceMs(guildId, userId) {
	const activity = userActivity(guildId, userId);
	return activity.voiceMs + (activity.voiceStartedAt ? Date.now() - activity.voiceStartedAt : 0);
}

function totalXp(activity, voiceMs) {
	return activity.messages * MESSAGE_XP + Math.floor((voiceMs / 3_600_000) * VOICE_XP_PER_HOUR);
}

function initializeTracking(client) {
	if (initializedClients.has(client)) return;
	initializedClients.add(client);

	// Start tracking members currently in voice when the command is first used.
	for (const guild of client.guilds.cache.values()) {
		for (const member of guild.members.cache.values()) {
			if (!member.user.bot && member.voice.channelId) {
				userActivity(guild.id, member.id).voiceStartedAt = Date.now();
			}
		}
	}

	client.on('messageCreate', (message) => {
		if (message.guild && !message.author.bot) {
			userActivity(message.guild.id, message.author.id).messages += 1;
		}
	});

	client.on('voiceStateUpdate', (oldState, newState) => {
		const member = newState.member || oldState.member;
		if (!member || member.user.bot) return;

		const activity = userActivity(member.guild.id, member.id);
		if (oldState.channelId && !newState.channelId && activity.voiceStartedAt) {
			activity.voiceMs += Date.now() - activity.voiceStartedAt;
			delete activity.voiceStartedAt;
		} else if (!oldState.channelId && newState.channelId) {
			activity.voiceStartedAt = Date.now();
		}
	});
}

module.exports = {
	name: 'rank',
	description: 'Check your server rank and XP from messages and voice activity.',
	data: {
		name: 'rank',
		description: 'Check your server rank and XP from messages and voice activity.',
		toJSON() {
			return {
				name: this.name,
				description: this.description,
			};
		},
	},

	async execute(message) {
		if (!message.guild) return message.reply('This command can only be used in a server.');

		initializeTracking(message.client);

		const users = guildUsers(message.guild.id);
		const activity = userActivity(message.guild.id, message.author.id);
		const voiceMs = trackedVoiceMs(message.guild.id, message.author.id);
		const xp = totalXp(activity, voiceMs);
		const leaderboard = [...users.entries()]
			.map(([userId, stats]) => ({ userId, xp: totalXp(stats, trackedVoiceMs(message.guild.id, userId)) }))
			.sort((a, b) => b.xp - a.xp);
		const rank = leaderboard.findIndex((entry) => entry.userId === message.author.id) + 1;

		return message.reply({
			embeds: [{
				color: 0x5865f2,
				title: `${message.author.username}'s Rank`,
				fields: [
					{ name: 'Server rank', value: `#${rank} of ${leaderboard.length}`, inline: true },
					{ name: 'Level', value: `${Math.floor(xp / 100)}`, inline: true },
					{ name: 'XP', value: `${xp} (${xp % 100}/100 to next level)`, inline: true },
					{ name: 'Messages', value: `${activity.messages}`, inline: true },
					{ name: 'Voice time', value: `${(voiceMs / 3_600_000).toFixed(2)} hours`, inline: true },
				],
				footer: { text: 'Activity tracking starts when the bot first handles this command and resets on restart.' },
			}],
		});
	},
};
