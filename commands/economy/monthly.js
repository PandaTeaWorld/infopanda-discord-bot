const Economy = require('../../models/economy.js');
const { MessageFlags } = require('discord.js');

const MONTHLY_PAYOUT = 10;
const COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

module.exports = {
	name: 'monthly',
	description: 'Claim your monthly economy payout.',
	data: {
		name: 'monthly',
		description: 'Claim your monthly economy payout.',
		toJSON() {
			return {
				name: this.name,
				description: this.description
			};
		}
	},

	async execute(message) {
		const isInteraction = typeof message.isChatInputCommand === 'function' && message.isChatInputCommand();
		const user = isInteraction ? message.user : message.author;
		if (!user) {
			throw new TypeError('Monthly payout requires a user.');
		}
		if (isInteraction && !message.deferred && !message.replied) {
			try {
				await message.deferReply({ flags: MessageFlags.Ephemeral });
			} catch (error) {
				if (error.code === 10062) return;
				throw error;
			}
		}
		const respond = content => isInteraction ? message.editReply(content) : message.channel.send(content);

		try {
			const userId = user.id;
			const guildId = message.guildId || 'global';
			const claim = await Economy.sequelize.transaction(async (transaction) => {
				await Economy.findOrCreate({
					where: { guildId, userId },
					defaults: { guildId, userId, silverBamboos: 0, lastMonthly: null },
					transaction
				});

				const account = await Economy.findOne({
					where: { guildId, userId },
					transaction,
					lock: transaction.LOCK.UPDATE
				});

				const now = Date.now();
				const lastClaim = account.lastMonthly
					? new Date(account.lastMonthly).getTime()
					: 0;
				const remaining = lastClaim + COOLDOWN_MS - now;

				if (remaining > 0) return { remaining };

				await account.increment('silverBamboos', {
					by: MONTHLY_PAYOUT,
					transaction
				});
				await account.update({ lastMonthly: new Date(now) }, { transaction });
				return { payout: MONTHLY_PAYOUT };
			});

			if (claim.remaining) {
				const days = Math.ceil(claim.remaining / (24 * 60 * 60 * 1000));
				return respond(`Your monthly payout is on cooldown for ${days} more day(s).`);
			}

			return respond(
				`You claimed **${claim.payout.toLocaleString()} Silver Bamboos**. Come back in 30 days!`
			);
		} catch (error) {
			console.error('Monthly payout error:', error);
			return respond('Unable to process your monthly payout right now.');
		}
	}
};
