const database = require("../../database/database.js");
const { SlashCommandBuilder } = require("discord.js");

const DAY = 24 * 60 * 60 * 1000;
const MAX_TIMEOUT = 28 * DAY;
const APPEAL_DELAY = 30 * DAY;

function parseDuration(input) {
	const match = /^(\d+)(s|m|h|d)$/i.exec(input || "");
	if (!match) return null;

	const units = { s: 1000, m: 60_000, h: 3_600_000, d: DAY };
	const duration = Number(match[1]) * units[match[2].toLowerCase()];
	return Number.isSafeInteger(duration) && duration > 0 && duration <= MAX_TIMEOUT
		? duration
		: null;
}

async function getDb() {
	const exported = await database;
	const db = exported?.db || exported?.database || exported;
	if (!db || typeof db.run !== "function") {
		throw new Error("database.js does not export a SQLite database");
	}
	return db;
}

async function execute(message, args) {
	if (!message.guild || !message.member) return;
	if (!message.member.permissions.has("ModerateMembers")) {
		return message.reply("You need the Moderate Members permission to use this command.");
	}

	const target = message.mentions.members.first();
	const duration = parseDuration(args[1]);
	if (!target || !duration) {
		return message.reply("Usage: mute @member <duration> [reason] (duration: 10m, 2h, or 1d; maximum 28d)");
	}
	if (target.id === message.author.id || target.user.bot) {
		return message.reply("You cannot mute yourself or a bot.");
	}
	if (!target.moderatable) {
		return message.reply("I cannot mute that member. Check my permissions and role position.");
	}

	const reason = args.slice(2).join(" ").trim() || "No reason provided";
	const now = Date.now();
	const appealableAt = now + APPEAL_DELAY;

	try {
		const db = await getDb();
		await db.run(`CREATE TABLE IF NOT EXISTS mute_cases (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			guild_id TEXT NOT NULL,
			user_id TEXT NOT NULL,
			moderator_id TEXT NOT NULL,
			reason TEXT NOT NULL,
			duration_ms INTEGER NOT NULL,
			created_at INTEGER NOT NULL,
			appealable_at INTEGER NOT NULL
		)`);

		await target.timeout(duration, `${reason} (moderator: ${message.author.tag})`);
		await db.run(
			`INSERT INTO mute_cases
				(guild_id, user_id, moderator_id, reason, duration_ms, created_at, appealable_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
			message.guild.id,
			target.id,
			message.author.id,
			reason,
			duration,
			now,
			appealableAt
		);

		const appealUrl = process.env.APPEAL_FORM_URL;
		const appealInfo = appealUrl
			? `Appeal form: ${appealUrl}\nThis mute becomes appealable after <t:${Math.floor(appealableAt / 1000)}:F>.`
			: `This mute becomes appealable after <t:${Math.floor(appealableAt / 1000)}:F>.`;
		await target.send(
			`You were muted in **${message.guild.name}** for: ${reason}\n${appealInfo}`
		).catch(() => null);

		return message.reply(`${target.user.tag} was muted. The mute and its appeal eligibility were recorded.`);
	} catch (error) {
		console.error("Mute command failed:", error);
		return message.reply("The mute could not be completed. Check the bot logs and database configuration.");
	}
}

module.exports = {
	data: new SlashCommandBuilder()
		.setName("mute")
		.setDescription("Mute a member and record the moderation action."),
	name: "mute",
	description: "Mute a member and record the moderation action.",
	usage: "mute @member <duration> [reason]",
	execute,
	run: execute,
};
