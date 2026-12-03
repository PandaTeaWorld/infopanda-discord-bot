const { SlashCommandBuilder } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('repository')
        .setDescription("Shares InfoPanda's public GitHub repository."),

    async execute(interaction) {
        await interaction.reply("InfoPanda's public GitHub repository: https://github.com/PandaTeaWorld/infopanda-discord-bot");
    },
};