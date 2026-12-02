const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	MessageFlags,
	SlashCommandBuilder,
} = require('discord.js');
const db = require('../../database/database');

const TABLE = 'no_ping_users';
const LISTENER_KEY = Symbol.for('infopanda.noPingListener');

function installMessageHandler(client, db) {
	if (client[LISTENER_KEY]) return;
	const isNoPingUser = db.prepare(
		`SELECT 1 FROM ${TABLE} WHERE guildId = ? AND userId = ?`,
	);

	client.on('messageCreate', async (message) => {
		if (!message.guild || message.author.bot || message.reference) return;

		const optedOutUsers = message.mentions.users.filter((user) =>
			isNoPingUser.get(message.guild.id, user.id),
		);
		if (optedOutUsers.size === 0) return;

		try {
			await message.delete();
			await message.channel.send({
				content: `${message.author}, your message was removed because ${optedOutUsers.map((user) => user.toString()).join(', ')} ${optedOutUsers.size === 1 ? 'is' : 'are'} on the no-ping list. Reply pings are not affected.`,
				allowedMentions: { users: [message.author.id], parse: [] },
			});
		} catch (error) {
			console.error('Unable to remove a no-ping message:', error);
		}
	});
	client[LISTENER_KEY] = true;
}

module.exports = {
	data: new SlashCommandBuilder()
		.setName('no-ping')
		.setDescription('Opt in or out of the no-ping list.'),

	async execute(interaction) {
		let phase = 'acknowledging the interaction';
		try {
			await interaction.deferReply({ flags: MessageFlags.Ephemeral });

			phase = 'checking the server context';
			if (!interaction.inGuild()) {
				return interaction.editReply({ content: 'The no-ping list is only available in a server.' });
			}

			phase = 'loading your no-ping preference';
			installMessageHandler(interaction.client, db);
			const userId = interaction.user.id;
			const guildId = interaction.guildId;
			const existing = db.prepare(
				`SELECT 1 FROM ${TABLE} WHERE guildId = ? AND userId = ?`,
			).get(guildId, userId);
			if (existing) {
				db.prepare(
					`DELETE FROM ${TABLE} WHERE guildId = ? AND userId = ?`,
				).run(guildId, userId);
				await interaction.editReply({ content: 'You have opted out of this server’s no-ping list.' });
				return;
			}

			const agreeId = `no-ping:agree:${interaction.id}`;
			const cancelId = `no-ping:cancel:${interaction.id}`;
			const embed = new EmbedBuilder()
				.setColor('#FFD1DC')
				.setTitle('Before you join the No-Ping List')
				.setFooter({ text: '୨୧︲This server uses the InfoPanda bot to manage the no-ping list. ㆍ🪷ˎ˗' })
				.setDescription([
					'The No-Ping List protects you from direct user mentions in this server.',
					'',
					'If you opt in, messages that directly mention you (except replies) will be removed, and the sender will be notified.',
					'',
					'This setting applies only to this server. Run `/no-ping` again to opt out at any time.',
					'',
					'Choose **Agree and opt in** only if you understand and accept this behavior.',
				].join('\n'));

			const row = new ActionRowBuilder().addComponents(
				new ButtonBuilder()
					.setCustomId(agreeId)
					.setLabel('Agree and opt in')
					.setStyle(ButtonStyle.Success),
				new ButtonBuilder()
					.setCustomId(cancelId)
					.setLabel('Cancel')
					.setStyle(ButtonStyle.Secondary),
			);
			phase = 'sending the consent prompt';
			await interaction.editReply({ embeds: [embed], components: [row] });
			const reply = await interaction.fetchReply();

			let confirmation;
			try {
				phase = 'waiting for your consent';
				confirmation = await reply.awaitMessageComponent({
					filter: component => component.user.id === userId,
					time: 60_000,
				});
			} catch (error) {
				if (error.code !== 'InteractionCollectorError' && error.name !== 'InteractionCollectorError') {
					throw error;
				}
				return interaction.editReply({
					content: 'No choice was received. You have not been added to the no-ping list.',
					embeds: [],
					components: [],
				});
			}

			if (confirmation.customId === cancelId) {
				return confirmation.update({
					content: 'Opt-in cancelled. You have not been added to the no-ping list.',
					embeds: [],
					components: [],
				});
			}

			await confirmation.deferUpdate();
			phase = 'saving your no-ping preference';
			installMessageHandler(interaction.client, db);
			db.prepare(
				`INSERT OR IGNORE INTO ${TABLE} (guildId, userId) VALUES (?, ?)`,
			).run(guildId, userId);
			await interaction.editReply({
				content: 'You have opted in to this server’s no-ping list.',
				embeds: [],
				components: [],
			});
		} catch (error) {
			// These errors mean Discord has expired or already acknowledged the interaction.
			if (error.code === 10062 || error.code === 40060) return;
			console.error(`No-ping command failed while ${phase}:`, error);

			const response = { content: 'The no-ping list is currently unavailable.', flags: MessageFlags.Ephemeral };
			try {
				if (interaction.deferred) await interaction.editReply(response);
				else if (interaction.replied) await interaction.followUp(response);
				else await interaction.reply(response);
			} catch (responseError) {
				console.error('Unable to respond to the no-ping interaction:', responseError);
			}
		}
	},
};
