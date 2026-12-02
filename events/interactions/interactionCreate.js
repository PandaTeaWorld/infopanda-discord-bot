const { Events, MessageFlags } = require('discord.js');

module.exports = {
    name: Events.InteractionCreate,
    async execute(interaction) {
        if (!interaction.isChatInputCommand()) return;

        const command = interaction.client.commands.get(interaction.commandName);

        if (!command) {
            console.error(`No command matching ${interaction.commandName} was found.`);
            return;
        }

        try {
            if (command.deferReplyOptions && !interaction.deferred && !interaction.replied) {
                await interaction.deferReply(command.deferReplyOptions);
            }
            await command.execute(interaction);
            console.log(`${interaction.user.tag} in #${interaction.channel.name} at ${interaction.guild.name} triggered an interaction named ${interaction.commandName}.`)
        } catch (error) {
            console.error(`${interaction.user.tag} in #${interaction.channel.name} at ${interaction.guild.name} tried executing ${interaction.commandName}, but there was an error.`);
            console.error(error);
            if (error.code === 10062) {
                const age = Date.now() - interaction.createdTimestamp;
                console.error(`Discord expired /${interaction.commandName} before it could be acknowledged (${age}ms after creation).`);
                return;
            }
            if (interaction.replied) return;

            try {
                const response = {
                    content: 'This command could not be completed. Please try again.',
                    flags: MessageFlags.Ephemeral,
                };
                if (interaction.deferred) {
                    await interaction.editReply(response);
                } else {
                    await interaction.reply(response);
                }
            } catch (replyError) {
                if (replyError.code !== 10062 && replyError.code !== 40060) {
                    console.error('Failed to send the command error response:', replyError);
                }
            }
        }
    },
};