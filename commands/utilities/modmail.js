const {
	EmbedBuilder,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
} = require('discord.js');
const { ModmailConfig, ModmailTicket } = require('../../models');

const CONFIG_KEY = 'main';

async function getConfiguredSupport(interaction) {
	const config = await ModmailConfig.findByPk(CONFIG_KEY);
	if (!config) {
		await interaction.editReply('Modmail has not been configured yet. A server manager can run `/modmail setup`.');
		return null;
	}
	if (config.guildId !== interaction.guildId) {
		await interaction.editReply('Modmail staff actions are only available in the configured support server.');
		return null;
	}
	return config;
}

async function isStaff(interaction, config) {
	const member = await interaction.guild.members.fetch(interaction.user.id);
	return member.roles.cache.has(config.staffRoleId)
		|| member.permissions.has(PermissionFlagsBits.ManageGuild);
}

module.exports = {
	deferReplyOptions: { flags: MessageFlags.Ephemeral },
	data: new SlashCommandBuilder()
		.setName('modmail')
		.setDescription('Configure and manage member DM support tickets.')
		.setDMPermission(false)
		.addSubcommand(subcommand => subcommand
			.setName('setup')
			.setDescription('Set this server as the Modmail support server.')
			.addRoleOption(option => option
				.setName('staff-role')
				.setDescription('Role whose members receive and handle tickets.')
				.setRequired(true)))
		.addSubcommand(subcommand => subcommand
			.setName('reply')
			.setDescription('Send a reply to a member’s open ticket.')
			.addIntegerOption(option => option
				.setName('ticket-id')
				.setDescription('Ticket number shown in the staff notification.')
				.setMinValue(1)
				.setRequired(true))
			.addStringOption(option => option
				.setName('message')
				.setDescription('Your reply to the member.')
				.setMaxLength(1900)
				.setRequired(true)))
		.addSubcommand(subcommand => subcommand
			.setName('close')
			.setDescription('Close a member’s open ticket.')
			.addIntegerOption(option => option
				.setName('ticket-id')
				.setDescription('Ticket number shown in the staff notification.')
				.setMinValue(1)
				.setRequired(true)))
		.addSubcommand(subcommand => subcommand
			.setName('privacy')
			.setDescription('View how Modmail handles support messages and ticket data.')),

	async execute(interaction) {
		const subcommand = interaction.options.getSubcommand();

		if (subcommand === 'privacy') {
			const privacyEmbed = new EmbedBuilder()
				.setColor('#CA7599')
				.setTitle('Bamboo SMP Modmail Privacy Policy')
				.setDescription('Here is how this bot currently handles messages sent to Modmail.')
				.addFields(
					{
						name: 'Who can see your messages',
						value: 'Your Modmail DMs, including message text and attachment links, are forwarded to members of the configured support server’s staff role. Staff replies are sent back to you by DM.',
					},
					{
						name: 'What the bot stores',
						value: 'The bot database stores ticket metadata: your Discord user ID, the support server ID, ticket status, and (when closed) the closing time and staff member ID. It does not store Modmail message text or attachments in that database.',
					},
					{
						name: 'Attachments and Discord data',
						value: 'Attachment names and links are included in staff notifications. Discord processes and hosts messages, DMs, and attachments under its own policies. Staff may also retain information outside this bot.',
					},
					{
						name: 'Retention and deletion',
						value: 'Closing a ticket changes its status but does not delete its messages or ticket record. This bot does not provide an automatic retention period or a user-facing deletion feature.',
					},
				)
				.setFooter({ text: 'This describes the bot’s current behavior; it is not legal advice.' });

			return interaction.editReply({ embeds: [privacyEmbed] });
		}

		if (subcommand === 'setup') {
			if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
				return interaction.editReply('You need Manage Server permission to configure Modmail.');
			}

			const staffRole = interaction.options.getRole('staff-role');
			if (staffRole.id === interaction.guildId) {
				return interaction.editReply('Choose a staff role other than @everyone.');
			}

			const config = await ModmailConfig.findByPk(CONFIG_KEY);
			const openTickets = await ModmailTicket.count({ where: { status: 'open' } });
			if (openTickets && (!config || config.guildId !== interaction.guildId)) {
				return interaction.editReply('Close existing tickets before changing the configured support server.');
			}

			if (config) {
				config.guildId = interaction.guildId;
				config.staffRoleId = staffRole.id;
				await config.save();
			} else {
				await ModmailConfig.create({
					configKey: CONFIG_KEY,
					guildId: interaction.guildId,
					staffRoleId: staffRole.id,
				});
			}

			return interaction.editReply(`Modmail is configured for **${interaction.guild.name}**. Members with ${staffRole} will receive ticket DMs.`);
		}

		const config = await getConfiguredSupport(interaction);
		if (!config) return;
		if (!await isStaff(interaction, config)) {
			return interaction.editReply('You need the configured staff role to manage Modmail tickets.');
		}

		const ticketId = interaction.options.getInteger('ticket-id');
		const ticket = await ModmailTicket.findOne({
			where: {
				id: ticketId,
				guildId: interaction.guildId,
				status: 'open',
			},
		});
		if (!ticket) {
			return interaction.editReply(`No open ticket **#${ticketId}** was found.`);
		}

		let user;
		try {
			user = await interaction.client.users.fetch(ticket.userId);
		} catch (error) {
			console.error(`Unable to load the user for Modmail ticket #${ticket.id}:`, error);
			return interaction.editReply('The ticket was found, but the member could not be reached.');
		}

		if (subcommand === 'reply') {
			const message = interaction.options.getString('message');
			const embed = new EmbedBuilder()
				.setColor(0x5865f2)
				.setTitle(`Staff reply — Ticket #${ticket.id}`)
				.setDescription(message)
				.setFooter({ text: `Reply from ${interaction.user.tag}` });

			try {
				await user.send({ embeds: [embed], allowedMentions: { parse: [] } });
			} catch (error) {
				console.error(`Unable to send a reply for Modmail ticket #${ticket.id}:`, error);
				return interaction.editReply('The reply could not be delivered. The member may have DMs disabled.');
			}

			return interaction.editReply(`Your reply was sent for ticket **#${ticket.id}**.`);
		}

		ticket.status = 'closed';
		ticket.closedAt = new Date();
		ticket.closedBy = interaction.user.id;
		await ticket.save();

		try {
			await user.send(`Your Modmail ticket **#${ticket.id}** has been closed. DM me again if you need further help.`);
		} catch (error) {
			console.error(`Unable to notify the user that Modmail ticket #${ticket.id} was closed:`, error);
			return interaction.editReply(`Ticket **#${ticket.id}** is closed, but I could not DM the member.`);
		}

		return interaction.editReply(`Ticket **#${ticket.id}** is closed.`);
	},
};
