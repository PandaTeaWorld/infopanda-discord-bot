const { Events } = require('discord.js');

const topics = [
    'If you could instantly become great at one skill, what would you choose?',
    'What is a small thing that always makes your day better?',
    'Which fictional world would you visit for a week?',
    'What is the best meal you have had recently?',
    'If you could travel anywhere tomorrow, where would you go?',
    'What game, show, or book would you recommend to everyone here?',
    'What is a hobby you would like to try?',
    'Would you rather explore the ocean or outer space?',
    'What is something you were surprised to learn recently?',
    'What does your ideal day off look like?',
    'Which song can instantly improve your mood?',
    'If you could have dinner with any fictional character, who would it be?',
    'What is your favorite comfort food?',
    'What is a place you would love to visit again?',
    'Which everyday invention do you appreciate the most?',
    'What is one thing you are looking forward to?',
    'Would you rather live in a city, by the sea, or in the countryside?',
    'What is the funniest thing that happened to you this week?',
    'If you could keep any animal as a friendly companion, what would you pick?',
    'What is a movie you can watch more than once?',
    'What fictional gadget would you most like to own?',
    'What is something you enjoyed as a kid that you still enjoy now?',
    'If you could master one instrument, which one would you choose?',
    'What is your favorite way to spend time with friends?',
    'Which season do you enjoy most, and why?',
    'What is the most interesting place you have visited?',
    'If you could create a new holiday, what would it celebrate?',
    'What is a useful tip or trick you recently learned?',
    'Would you rather have a personal chef or a personal chauffeur?',
    'What topic could you happily talk about for an hour?',
    'What innocent thing would you go to jail for?',
];

const triggers = new Set([
    'topic',
    'new topic',
    'newtopic',
    '!topic',
    '!newtopic',
    'give us a topic',
    'give me a topic',
]);
const channelCooldowns = new WeakMap();
const cooldownMs = 60 * 1000;

module.exports = {
    name: Events.MessageCreate,
    async execute(message) {
        if (message.author.bot || !message.guild) return;
        if (!triggers.has(message.content.trim().toLowerCase())) return;

        const now = Date.now();
        const channelState = channelCooldowns.get(message.channel) || {
            lastResponseAt: 0,
            lastTopicIndex: -1,
        };
        if (now - channelState.lastResponseAt < cooldownMs) return;

        let topicIndex;
        do {
            topicIndex = Math.floor(Math.random() * topics.length);
        } while (topics.length > 1 && topicIndex === channelState.lastTopicIndex);

        channelState.lastResponseAt = now;
        channelState.lastTopicIndex = topicIndex;
        channelCooldowns.set(message.channel, channelState);

        await message.reply({
            content: `💬 **Conversation starter:** ${topics[topicIndex]}`,
            allowedMentions: { repliedUser: false },
        });
    },
};