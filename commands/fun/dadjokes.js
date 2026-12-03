const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { DadJokeRole } = require('../../models');

module.exports = {
	data: new SlashCommandBuilder()
		.setName('dadjokes')
		.setDescription('Manage who can trigger dad jokes.')
		.setDMPermission(false)
		.addSubcommand(subcommand => subcommand
			.setName('add-role')
			.setDescription('Allow members with a role to trigger dad jokes.')
			.addRoleOption(option => option
				.setName('role')
				.setDescription('The role to allow.')
				.setRequired(true)))
		.addSubcommand(subcommand => subcommand
			.setName('remove-role')
			.setDescription('Remove a role from the dad joke allowlist.')
			.addRoleOption(option => option
				.setName('role')
				.setDescription('The role to remove.')
				.setRequired(true)))
		.addSubcommand(subcommand => subcommand
			.setName('list-roles')
			.setDescription('Show which roles can trigger dad jokes.')),

	async execute(interaction) {
		const subcommand = interaction.options.getSubcommand();
		const canManage = interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);

		if (subcommand !== 'list-roles' && !canManage) {
			return interaction.reply({
				content: 'You need Manage Server permission to change the dad joke allowlist.',
				flags: MessageFlags.Ephemeral,
			});
		}

		if (subcommand === 'list-roles') {
			const allowedRoles = await DadJokeRole.findAll({
				where: { guildId: interaction.guildId },
				order: [['roleId', 'ASC']],
			});
			const roleList = allowedRoles.length
				? allowedRoles.map(entry => `<@&${entry.roleId}>`).join('\n')
				: 'No roles are configured. Only members with Manage Server permission can trigger dad jokes.';

			return interaction.reply({
				content: roleList,
				allowedMentions: { parse: [] },
				flags: MessageFlags.Ephemeral,
			});
		}

		const role = interaction.options.getRole('role', true);
		if (subcommand === 'add-role') {
			if (role.id === interaction.guildId) {
				return interaction.reply({
					content: 'The @everyone role cannot be allowed, since that would let everyone trigger dad jokes.',
					flags: MessageFlags.Ephemeral,
				});
			}

			const [, created] = await DadJokeRole.findOrCreate({
				where: { guildId: interaction.guildId, roleId: role.id },
			});
			return interaction.reply({
				content: created
					? `Members with ${role} can now trigger dad jokes.`
					: `${role} is already allowed to trigger dad jokes.`,
				allowedMentions: { parse: [] },
				flags: MessageFlags.Ephemeral,
			});
		}

		const removed = await DadJokeRole.destroy({
			where: { guildId: interaction.guildId, roleId: role.id },
		});
		return interaction.reply({
			content: removed
				? `Members with ${role} can no longer trigger dad jokes.`
				: `${role} was not on the dad joke allowlist.`,
			allowedMentions: { parse: [] },
			flags: MessageFlags.Ephemeral,
		});
	},
};
