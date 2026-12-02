const { SlashCommandBuilder } = require('discord.js');

module.exports = {
	data: new SlashCommandBuilder()
		.setName('hello')
		.setDMPermission(false)
		.setDescription('Hello InfoPanda?'),
		category: 'fun',
	async execute(interaction) {
		interaction.reply("Hello I'm InfoPanda! How can i help you?");
	},

};