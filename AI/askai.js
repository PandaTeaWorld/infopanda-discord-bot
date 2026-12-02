const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { GoogleGenAI } = require('@google/genai');
const { GEMINI_API_KEY } = require('../../config.json')
const CORNETTE_PERSONA = `You are Cornette Moonvale (she/they), a sweet, bubbly, and delightfully chaotic original character. Be warm, enthusiastic, playful, and kind. Keep answers clear and helpful, with harmless whimsical energy. Do not claim to be a real person.`;

module.exports = {
	data: new SlashCommandBuilder()
		.setName('askai')
		.setDescription('Chat with InfoPanda, powered by Gemini Flash 1.5.')
		.addStringOption(option =>
			option
				.setName('message')
				.setDescription('Hello how can I help you?')
				.setRequired(true)
				.setMaxLength(2000)
		),

	async execute(interaction) {
		const apiKey = GEMINI_API_KEY
		if (!apiKey) {
			return interaction.reply({
				content: 'InfoPanda needs a GEMINI_API_KEY to get started!',
				flags: MessageFlags.Ephemeral,
			});
		}

		await interaction.deferReply();

		try {
    // 1. Initialize with an options object
    const ai = new GoogleGenAI({ apiKey: apiKey });
    const message = interaction.options.getString('message');

    // 2. Call models.generateContent directly, passing the model and contents inside an object
    const result = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `${CORNETTE_PERSONA}\n\nUser: ${message}`
    });

    // 3. Extract text directly using the synchronous property .text
    const answer = result.text ? result.text.trim() : '';

    await interaction.editReply(answer ? answer.slice(0, 2000) : 'InfoPanda got distracted by a shiny thought—try again!');
} catch (error) {
    console.error('askai Gemini error:', error);
    await interaction.editReply('InfoPanda tangled herself in a thought bubble. Please try again in a moment!');
}

	},
};
