const database = require("../../database/database.js");
const Sequelize = require("sequelize");
const { SlashCommandBuilder } = require("discord.js");

function getKickLogModel() {
	const existingModel = database.KickLog || database.models?.KickLog || database.sequelize?.models?.KickLog;
	if (existingModel) return existingModel;

	const sequelize = [database.sequelize, database].find((candidate) => typeof candidate?.define === "function");
	if (!sequelize) return null;

	return sequelize.models?.KickLog || sequelize.define("KickLog", {
		guildId: { type: Sequelize.STRING, allowNull: false },
		targetId: { type: Sequelize.STRING, allowNull: false },
		moderatorId: { type: Sequelize.STRING, allowNull: false },
		reason: { type: Sequelize.TEXT, allowNull: false },
	}, { timestamps: true });
}

module.exports = {
	data: new SlashCommandBuilder()
		.setName("kick")
		.setDescription("Kick a member from the server."),
	name: "kick",
	description: "Kick a member from the server.",
	usage: "kick <member> [reason]",

	async execute(message, args) {
		if (!message.guild || !message.member) return;

		const hasPermission = message.member.hasPermission
			? message.member.hasPermission("KICK_MEMBERS")
			: message.member.permissions.has("KickMembers");
		if (!hasPermission) return message.reply("You need the Kick Members permission to use this command.");

		const targetId = args[0]?.replace(/[<@!>]/g, "");
		if (!targetId) return message.reply("Usage: `kick <member> [reason]`");

		let target;
		try {
			target = await message.guild.members.fetch(targetId);
		} catch {
			return message.reply("I couldn't find that member in this server.");
		}

		const botMember = message.guild.me || message.guild.members.me;
		const botCanKick = botMember?.hasPermission
			? botMember.hasPermission("KICK_MEMBERS")
			: botMember?.permissions.has("KickMembers");
		if (!botCanKick) return message.reply("I need the Kick Members permission to do that.");
		if (!target.kickable) return message.reply("I can't kick that member. Check role hierarchy and permissions.");

		const reason = args.slice(1).join(" ").trim() || "No reason provided";
		try {
			await target.kick(`${reason} (by ${message.author.tag})`);
		} catch {
			return message.reply("The kick failed. Check my permissions and role hierarchy.");
		}

		try {
			const KickLog = getKickLogModel();
			if (KickLog) {
				await KickLog.sync();
				await KickLog.create({
					guildId: message.guild.id,
					targetId: target.id,
					moderatorId: message.author.id,
					reason,
				});
			}
		} catch (error) {
			console.error("Failed to save kick log:", error);
		}

		return message.channel.send(`${target.user.tag} was kicked. Reason: ${reason}`);
	},
};
