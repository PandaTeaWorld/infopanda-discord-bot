const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const fs = require('node:fs');
const path = require('node:path');

const dataDirectory = path.join(process.cwd(), 'data');
fs.mkdirSync(dataDirectory, { recursive: true });
const recordsPath = path.join(dataDirectory, 'hitters.json');

let hitters = fs.existsSync(recordsPath)
	? JSON.parse(fs.readFileSync(recordsPath, 'utf8'))
	: [];

if (!Array.isArray(hitters)) hitters = [];

function saveHitters() {
	fs.writeFileSync(recordsPath, JSON.stringify(hitters, null, 2));
}

module.exports = {
	data: new SlashCommandBuilder()
		.setName('hitter')
		.setDescription('Manage the game hitter records.')
		.addSubcommand(subcommand =>
			subcommand
				.setName('add')
				.setDescription('Add a Roblox account to the hitter records.')
				.addStringOption(option =>
					option.setName('user_id').setDescription('Roblox numeric user ID').setRequired(true)
				)
				.addStringOption(option =>
					option.setName('username').setDescription('Roblox username').setRequired(true)
				)
		)
		.addSubcommand(subcommand =>
			subcommand
				.setName('remove')
				.setDescription('Remove an account from the hitter records by Roblox ID.')
				.addStringOption(option =>
					option.setName('user_id').setDescription('Roblox numeric user ID').setRequired(true)
				)
		)
		.addSubcommand(subcommand =>
			subcommand
				.setName('identify')
				.setDescription('Look up a Roblox account in the hitter records.')
				.addStringOption(option =>
					option.setName('account').setDescription('Roblox user ID or username').setRequired(true)
				)
		),

	async execute(interaction) {
		const subcommand = interaction.options.getSubcommand();

		if ((subcommand === 'add' || subcommand === 'remove') &&
				!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
			return interaction.reply({ content: 'You need Manage Server permission to change records.', flags: MessageFlags.Ephemeral });
		}

		if (subcommand === 'add') {
			const userId = interaction.options.getString('user_id').trim();
			const username = interaction.options.getString('username').trim();

			if (!/^\d+$/.test(userId) || !username || username.length > 20) {
				return interaction.reply({ content: 'Provide a numeric Roblox user ID and a username (up to 20 characters).', flags: MessageFlags.Ephemeral });
			}

			if (hitters.some(record => record.user_id === userId)) {
				return interaction.reply({ content: 'That Roblox user ID is already in the records.', flags: MessageFlags.Ephemeral });
			}

			hitters.push({
				user_id: userId,
				username,
				added_by: interaction.user.id,
				added_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
			});
			saveHitters();
			return interaction.reply(`Added **${username}** (ID: ${userId}) to the hitter records.`);
		}

		if (subcommand === 'remove') {
			const userId = interaction.options.getString('user_id').trim();
			if (!/^\d+$/.test(userId)) {
				return interaction.reply({ content: 'The Roblox user ID must be numeric.', flags: MessageFlags.Ephemeral });
			}

			const existingIndex = hitters.findIndex(record => record.user_id === userId);
			if (existingIndex !== -1) {
				hitters.splice(existingIndex, 1);
				saveHitters();
			}
			return interaction.reply(existingIndex !== -1
				? `Removed Roblox user ID ${userId} from the hitter records.`
				: 'No record was found for that Roblox user ID.');
		}

		const account = interaction.options.getString('account').trim();
		const record = /^\d+$/.test(account)
			? hitters.find(entry => entry.user_id === account)
			: hitters.find(entry => entry.username.toLowerCase() === account.toLowerCase());

		if (!record) {
			return interaction.reply({ content: 'No matching hitter record was found.', flags: MessageFlags.Ephemeral });
		}

		return interaction.reply(
			`Record found: **${record.username}** (Roblox ID: ${record.user_id}; added <t:${Math.floor(new Date(`${record.added_at.replace(' ', 'T')}Z`).getTime() / 1000)}:R>).`
		);
	},
};
