import { SlashCommandBuilder, EmbedBuilder, MessageFlags } from 'discord.js';

export const data = new SlashCommandBuilder()
    .setName('help')
    .setDescription('Displays a list of available InfoPanda commands.');

export async function execute(interaction) {
    const helpEmbed = new EmbedBuilder()
        .setTitle('🐼 InfoPanda Help & Commands')
        .setDescription('Here is a list of available commands you can use in this server:')
        .setColor('#B0E0E6')
        .addFields(
            { name: '/askai', value: 'Talk or Ask InfoPanda anything your heart desires.' },
            { name: '/blacklist', value: 'Submit a server or user blacklist report for staff review.' },
            { name: '/help', value: 'Displays this help command menu.' },
            { name: '/getinfo', value: 'Looks up someone by their Roblox username.' },
        )
        .setFooter({ text: `Requested by ${interaction.user.username} • InfoPanda Bot` })
        .setTimestamp();

    await interaction.reply({ embeds: [helpEmbed], flags: MessageFlags.Ephemeral });
}