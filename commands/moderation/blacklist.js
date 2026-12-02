const { 
    SlashCommandBuilder, 
    EmbedBuilder, 
    PermissionFlagsBits, 
    ActionRowBuilder, 
    ButtonBuilder, 
    ButtonStyle 
} = require('discord.js');
const db = require('../../database/database.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('blacklist')
        .setDescription('Cross-server blacklist system management')
        .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
        .addSubcommand(sub =>
            sub
                .setName('add')
                .setDescription('Add a user to the cross-server blacklist')
                .addUserOption(opt => opt.setName('user').setDescription('The user to blacklist').setRequired(true))
                .addStringOption(opt => opt.setName('reason').setDescription('Reason for the blacklist').setRequired(true))
                .addStringOption(opt => opt.setName('proof').setDescription('URL or screenshot proof').setRequired(true))
                .addStringOption(opt => opt.setName('user_ids').setDescription('Additional user IDs separated by commas or spaces').setRequired(false))
        )
        .addSubcommand(sub =>
            sub
                .setName('check')
                .setDescription('Cross-reference a user against cross-server blacklists')
                .addUserOption(opt => opt.setName('user').setDescription('The user to check').setRequired(true))
        )
        .addSubcommand(sub =>
            sub
                .setName('list')
                .setDescription('List all cross-server blacklist records')
        )
        .addSubcommand(sub =>
            sub
                .setName('optout')
                .setDescription('Remove a user from the cross-server blacklist')
                .addUserOption(opt => opt.setName('user').setDescription('The user to remove').setRequired(true))
        ),

    async execute(interaction) {
        // Acknowledge immediately to stay within Discord's interaction response deadline.
        await interaction.deferReply();
        const subcommand = interaction.options.getSubcommand();

        if (subcommand === 'add') {
            const targetUser = interaction.options.getUser('user');
            const additionalIds = (interaction.options.getString('user_ids') || '').split(/[\s,]+/).filter(Boolean);
            const userIds = [...new Set([targetUser.id, ...additionalIds])];
            const reason = interaction.options.getString('reason');
            const proof = interaction.options.getString('proof');
            const timestamp = Date.now();

            if (userIds.length > 25 || userIds.some(id => !/^\d{17,20}$/.test(id))) {
                return interaction.editReply({ content: 'Provide up to 25 valid Discord user IDs.' });
            }

            try {
                const insert = db.prepare(`
                    INSERT INTO blacklists (userId, guildId, guildName, reason, proof, moderatorId, timestamp) 
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                `);

                db.transaction(() => {
                    for (const userId of userIds) {
                        insert.run(userId, interaction.guild.id, interaction.guild.name, reason, proof, interaction.user.id, timestamp);
                    }
                })();

                const embed = new EmbedBuilder()
                    .setTitle('🚨 Users Blacklisted Centrally')
                    .setColor('#6437ad')
                    .addFields(
                        { name: `Target Users (${userIds.length})`, value: userIds.map(id => `<@${id}> (\`${id}\`)`).join('\n') },
                        { name: 'Server Name', value: interaction.guild.name, inline: true },
                        { name: 'Reason', value: reason },
                        { name: 'Proof', value: proof }
                    )
                    .setTimestamp();

                await interaction.editReply({ embeds: [embed] });
            } catch (err) {
                console.error(err);
                await interaction.editReply({ content: 'Failed to insert blacklist record.' });
            }
        } 
        else if (subcommand === 'check') {
            const targetUser = interaction.options.getUser('user');

            try {
                const query = db.prepare(`SELECT * FROM blacklists WHERE userId = ?`);
                const rows = query.all(targetUser.id);

                if (!rows || rows.length === 0) {
                    const cleanEmbed = new EmbedBuilder()
                        .setTitle('✅ Clean Record')
                        .setDescription(`No cross-server blacklist records found for **${targetUser.tag}** (\`${targetUser.id}\`).`)
                        .setColor('#b87696');

                    return interaction.editReply({ embeds: [cleanEmbed] });
                }

                const embeds = rows.map((entry, index) => {
                    return new EmbedBuilder()
                        .setTitle(`⚠️ Cross-Server Blacklist Found (${index + 1}/${rows.length})`)
                        .setColor('#7d359a')
                        .setThumbnail(targetUser.displayAvatarURL())
                        .addFields(
                            { name: 'Target User', value: `${targetUser.tag}\n(\`${targetUser.id}\`)`, inline: true },
                            { name: 'Flagged In Server', value: `**${entry.guildName}**\n(\`${entry.guildId}\`)`, inline: true },
                            { name: 'Moderator ID', value: `<@${entry.moderatorId}>`, inline: true },
                            { name: 'Reason', value: entry.reason },
                            { name: 'Proof Link / Details', value: entry.proof },
                            { name: 'Report Date', value: `<t:${Math.floor(entry.timestamp / 1000)}:R>` }
                        );
                });

                if (embeds.length === 1) {
                    return interaction.editReply({ embeds: [embeds[0]] });
                }

                let currentPage = 0;
                const getRow = (page) => new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId('prev').setLabel('Previous').setStyle(ButtonStyle.Primary).setDisabled(page === 0),
                    new ButtonBuilder().setCustomId('next').setLabel('Next').setStyle(ButtonStyle.Primary).setDisabled(page === embeds.length - 1)
                );

                const response = await interaction.editReply({
                    embeds: [embeds[0]],
                    components: [getRow(0)]
                });

                const collector = response.createMessageComponentCollector({
                    filter: i => i.user.id === interaction.user.id,
                    time: 60000
                });

                collector.on('collect', async i => {
                    if (i.customId === 'prev') currentPage--;
                    if (i.customId === 'next') currentPage++;

                    await i.update({
                        embeds: [embeds[currentPage]],
                        components: [getRow(currentPage)]
                    });
                });

                collector.on('end', () => {
                    interaction.editReply({ components: [] }).catch(() => {});
                });

            } catch (err) {
                console.error(err);
                await interaction.editReply({ content: 'Error checking database records.' });
            }
        }
        else if (subcommand === 'list') {
            try {
                const rows = db.prepare('SELECT * FROM blacklists ORDER BY timestamp DESC').all();

                if (rows.length === 0) {
                    return interaction.editReply({ content: 'No blacklist records found.' });
                }

                const recordsPerPage = 5;
                const pageCount = Math.ceil(rows.length / recordsPerPage);
                const getEmbed = page => {
                    const pageRows = rows.slice(page * recordsPerPage, (page + 1) * recordsPerPage);
                    const embed = new EmbedBuilder()
                        .setTitle(`Cross-Server Blacklist Records (${rows.length})`)
                        .setColor('#7d359a')
                        .setFooter({ text: `Page ${page + 1} of ${pageCount}` });

                    for (const [index, entry] of pageRows.entries()) {
                        const details = [
                            `Server: ${entry.guildName} (${entry.guildId})`,
                            `Moderator: ${entry.moderatorId}`,
                            `Reason: ${entry.reason}`,
                            `Proof: ${entry.proof}`,
                            `Date: <t:${Math.floor(entry.timestamp / 1000)}:R>`
                        ].join('\n');

                        embed.addFields({
                            name: `Record ${page * recordsPerPage + index + 1} — User ${entry.userId}`,
                            value: details.length > 1024 ? `${details.slice(0, 1021)}...` : details
                        });
                    }

                    return embed;
                };

                if (pageCount === 1) {
                    return interaction.editReply({ embeds: [getEmbed(0)] });
                }

                let currentPage = 0;
                const getRow = page => new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId('blacklist-list-prev').setLabel('Previous').setStyle(ButtonStyle.Primary).setDisabled(page === 0),
                    new ButtonBuilder().setCustomId('blacklist-list-next').setLabel('Next').setStyle(ButtonStyle.Primary).setDisabled(page === pageCount - 1)
                );
                const response = await interaction.editReply({ embeds: [getEmbed(0)], components: [getRow(0)] });
                const collector = response.createMessageComponentCollector({
                    filter: i => i.user.id === interaction.user.id,
                    time: 60000
                });

                collector.on('collect', async i => {
                    if (i.customId === 'blacklist-list-prev') currentPage--;
                    if (i.customId === 'blacklist-list-next') currentPage++;
                    await i.update({ embeds: [getEmbed(currentPage)], components: [getRow(currentPage)] });
                });

                collector.on('end', () => {
                    interaction.editReply({ components: [] }).catch(() => {});
                });
            } catch (err) {
                console.error(err);
                await interaction.editReply({ content: 'Error listing blacklist records.' });
            }
        }
        else if (subcommand === 'optout') {
            const targetUser = interaction.options.getUser('user');

            try {
                const result = db.prepare('DELETE FROM blacklists WHERE userId = ?').run(targetUser.id);
                const message = result.changes > 0
                    ? `Removed ${targetUser.tag} from the cross-server blacklist (${result.changes} record${result.changes === 1 ? '' : 's'} deleted).`
                    : `No blacklist records found for ${targetUser.tag}.`;

                await interaction.editReply({ content: message });
            } catch (err) {
                console.error(err);
                await interaction.editReply({ content: 'Failed to remove blacklist records.' });
            }
        }
    }
};