const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('privacy')
        .setDescription('Explains the data privacy and training policies of the Google Gemini.'),
    
    async execute(interaction) {
        const privacyEmbed = new EmbedBuilder()
            .setColor('#F29CA4')
            .setTitle('🔒 Google AI Studio: Free Tier Privacy')
            .setDescription('InfoPanda AI respects your privacy and does not store user data. However when using the Free Tier of Google Gemini, please be aware of the following policies regarding data usage and training purposes.')
            .addFields(
                {
                    name: '<a:PandaTea_Cheesu_DNS:1554903576537731143> The "Training" Catch',
                    value: 'When using the Free Tier, Google may use your prompts, responses, and connected dataset logs to improve its products and train its future AI models.'
                },
                {
                    name: '<a:PandaTea_DerpSticker_DNS:1554921188839395400> Human Reviewers',
                    value: 'Because your data can be utilized for product improvements, snippets of your inputs may be read by human reviewers. You should strictly avoid pasting sensitive code, customer emails, medical notes, or PII (Personally Identifiable Information) while on the free tier.'
                },
                {
                    name: '<a:PandaTea_Wink_DNS:1554925885625466890> How to Protect Yourself',
                    value: 'InfoPanda, Bamboo SMP or the server staff do not store user data, AI prompts or responses. However, to ensure your privacy is proteccted, please avoid sharing sensitive information in your AI prompts with InfoPanda. Bamboo SMP is not responsible for any data that may be collected by Google for training purposes. If you wish to avoid this, continue using the free tier with caution.'
                }
            )
            .setFooter({ text: 'Information sourced from official Google AI Studio policies.' });

        await interaction.reply({ embeds: [privacyEmbed] });
    },
};