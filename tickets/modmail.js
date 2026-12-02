const { EmbedBuilder, Events } = require('discord.js');
const { ModmailConfig, ModmailTicket } = require('../models');

const CONFIG_KEY = 'main';

function createTicketEmbed(ticket, message, isNewTicket) {
	const attachments = [...message.attachments.values()]
		.slice(0, 10)
		.map(attachment => `${(attachment.name || 'Attachment').replace(/[\r\n]/g, ' ').slice(0, 100)}: ${attachment.url}`);
	const description = [
		message.content.trim() || '*No text content.*',
		attachments.length ? `Attachments:\n${attachments.join('\n')}` : '',
	].filter(Boolean).join('\n\n').slice(0, 4000);

	return new EmbedBuilder()
		.setColor(isNewTicket ? '#8E9B85' : '#D59FB5')
		.setTitle(`${isNewTicket ? 'New ticket' : 'New message'} #${ticket.id}`)
		.setAuthor({
			name: message.author.tag,
			iconURL: message.author.displayAvatarURL(),
		})
		.setDescription(description)
		.addFields({
			name: 'Member',
			value: `<@${ticket.userId}> (${ticket.userId})`,
		})
		.setFooter({ text: `Use /modmail reply or /modmail close with ticket ID ${ticket.id}.` })
		.setTimestamp(message.createdAt);
}

async function sendMemberNotice(user, content) {
	try {
		await user.send(content);
		return true;
	} catch (error) {
		console.error(`Unable to send a Modmail notice to user ${user.id}:`, error);
		return false;
	}
}

async function getStaffMembers(guild, staffRoleId) {
	const role = await guild.roles.fetch(staffRoleId);
	if (!role) {
		throw new Error(`Configured Modmail staff role ${staffRoleId} no longer exists.`);
	}

	if (guild.members.cache.size < guild.memberCount) {
		await guild.members.fetch();
	}

	return [...role.members.values()].filter(member => !member.user.bot);
}

async function notifyStaff(staffMembers, ticket, message, isNewTicket) {
	const embed = createTicketEmbed(ticket, message, isNewTicket);
	const results = await Promise.all(staffMembers.map(async member => {
		try {
			await member.send({ embeds: [embed], allowedMentions: { parse: [] } });
			return { memberId: member.id, error: null };
		} catch (error) {
			return { memberId: member.id, error };
		}
	}));

	for (const result of results) {
		if (result.error) {
			console.error(`Unable to notify Modmail staff member ${result.memberId} about ticket #${ticket.id}:`, result.error);
		}
	}

	return results.filter(result => !result.error).length;
}

module.exports = {
	name: Events.MessageCreate,
	async execute(message) {
		if (message.author.bot || message.guild) return;

		try {
			const config = await ModmailConfig.findByPk(CONFIG_KEY);
			if (!config) {
				await sendMemberNotice(message.author, 'Modmail is not configured for this bot yet.');
				return;
			}

			const guild = message.client.guilds.cache.get(config.guildId)
				|| await message.client.guilds.fetch(config.guildId);
			try {
				await guild.members.fetch(message.author.id);
			} catch (error) {
				if (error.code === 10007) {
					await sendMemberNotice(message.author, `You need to be a member of **${guild.name}** to open a support ticket.`);
					return;
				}
				throw error;
			}

			const staffMembers = await getStaffMembers(guild, config.staffRoleId);
			if (staffMembers.length === 0) {
				await sendMemberNotice(message.author, 'There are no available staff members for Modmail right now. Please try again later.');
				return;
			}

			const where = {
				guildId: config.guildId,
				userId: message.author.id,
				status: 'open',
			};
			let ticket = await ModmailTicket.findOne({ where });
			let isNewTicket = false;
			if (!ticket) {
				try {
					ticket = await ModmailTicket.create({
						guildId: config.guildId,
						userId: message.author.id,
					});
					isNewTicket = true;
				} catch (error) {
					if (error.name !== 'SequelizeUniqueConstraintError') throw error;
					ticket = await ModmailTicket.findOne({ where });
					if (!ticket) throw error;
				}
			}

			const notifiedStaff = await notifyStaff(staffMembers, ticket, message, isNewTicket);
			if (isNewTicket || !notifiedStaff) {
				const notice = notifiedStaff
					? `Your Modmail ticket **#${ticket.id}** is open. Your messages are shared with the support staff of **${guild.name}**; reply here to continue.`
					: `Your Modmail ticket **#${ticket.id}** is open, but staff could not be notified. Your messages are shared with the support staff of **${guild.name}**. Please try again later.`;
				await sendMemberNotice(message.author, notice);
			}
		} catch (error) {
			console.error(`Modmail failed while handling a DM from ${message.author.id}:`, error);
			await sendMemberNotice(message.author, 'I could not deliver your message to Modmail. Please try again later.');
		}
	},
};