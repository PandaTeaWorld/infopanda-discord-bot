const { EmbedBuilder } = require('discord.js');
const db = require('../database/database.js');

module.exports = {
    name: 'guildMemberAdd',
    async execute(member) {
        try {
            const query = db.prepare(`SELECT * FROM blacklists WHERE userId = ?`);
            const rows = query.all(member.id);

            if (!rows || rows.length === 0) return;

            const alertChannelId = process.env.MOD_LOG_CHANNEL_ID;
            let alertChannel = member.guild.channels.cache.get(alertChannelId);
            
            if (!alertChannel) {
                alertChannel = member.guild.channels.cache.find(
                    c => c.name === 'mod-logs' || c.name === 'blacklist-alerts'
                );
            }

            if (!alertChannel) return;

            const alertEmbed = new EmbedBuilder()
                .setTitle('🚨 SECURITY ALERT: Blacklisted User Joined!')
                .setDescription(`A user who has been blacklisted on one or more partnered servers has just joined **${member.guild.name}**.`)
                .setColor(0xFF0000)
                .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
                .addFields(
                    { name: 'User', value: `${member.user.tag} (\`${member.id}\`)`, inline: false },
                    { name: 'Account Created', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
                    { name: 'Total Blacklist Records', value: `${rows.length} record(s) found`, inline: true }
                )
                .setTimestamp();

            rows.slice(0, 3).forEach((entry, index) => {
                alertEmbed.addFields({
                    name: `Record #${index + 1} (From Server: ${entry.guildName})`,
                    value: `**Reason:** ${entry.reason}\n**Proof:** ${entry.proof}\n**Moderator:** <@${entry.moderatorId}>`
                });
            });

            await alertChannel.send({
                content: `<@&${process.env.MODERATOR_ROLE_ID}>`,
                embeds: [alertEmbed]
            });
        } catch (err) {
            console.error('Error querying native SQLite on member join:', err);
        }
    }
};