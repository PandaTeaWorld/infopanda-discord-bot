const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { Birthday } = require('../../models');

function isValidBirthday(value) {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return false;

	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	if (year < 1 || month < 1 || month > 12) return false;

	const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
	const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
	if (day < 1 || day > daysInMonth[month - 1]) return false;

	return value <= new Date().toISOString().slice(0, 10);
}

function formatBirthday(value) {
	return new Intl.DateTimeFormat('en', {
		dateStyle: 'long',
		timeZone: 'UTC',
	}).format(new Date(`${value}T00:00:00.000Z`));
}

module.exports = {
	deferReplyOptions: { flags: MessageFlags.Ephemeral },
	data: new SlashCommandBuilder()
		.setName('birthday')
		.setDescription('Save or manage your birthday in this server.')
		.setDMPermission(false)
		.addSubcommand(subcommand => subcommand
			.setName('set')
			.setDescription('Set your birthday.')
			.addStringOption(option => option
				.setName('date')
				.setDescription('Your birthday in YYYY-MM-DD format.')
				.setRequired(true)))
		.addSubcommand(subcommand => subcommand
			.setName('view')
			.setDescription('View the birthday you have saved.'))
		.addSubcommand(subcommand => subcommand
			.setName('remove')
			.setDescription('Remove your saved birthday.')),

	async execute(interaction) {
		const subcommand = interaction.options.getSubcommand();
		const where = { guildId: interaction.guildId, userId: interaction.user.id };

		if (subcommand === 'set') {
			const birthday = interaction.options.getString('date');
			if (!isValidBirthday(birthday)) {
				return interaction.editReply('Enter a real birthday on or before today in `YYYY-MM-DD` format.');
			}

			const savedBirthday = await Birthday.findOne({ where });
			if (savedBirthday) {
				savedBirthday.birthday = birthday;
				await savedBirthday.save();
			} else {
				await Birthday.create({ ...where, birthday });
			}

			return interaction.editReply(`Your birthday has been saved as **${formatBirthday(birthday)}**.`);
		}

		const savedBirthday = await Birthday.findOne({ where });
		if (subcommand === 'view') {
			if (!savedBirthday) {
				return interaction.editReply('You have not set a birthday in this server yet.');
			}
			return interaction.editReply(`Your saved birthday is **${formatBirthday(savedBirthday.birthday)}**.`);
		}

		if (!savedBirthday) {
			return interaction.editReply('You do not have a saved birthday to remove.');
		}

		await savedBirthday.destroy();
		return interaction.editReply('Your saved birthday has been removed.');
	},
};