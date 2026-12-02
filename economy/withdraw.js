const Economy = require('../../models/economy');

module.exports = {
	data: {
		name: 'withdraw',
		description: 'Move funds from your bank to your wallet.',
		toJSON() {
			return {
				name: this.name,
				description: this.description,
			};
		},
	},
	name: 'withdraw',
	aliases: ['with'],
	description: 'Move funds from your bank to your wallet.',

	async execute(message, args = []) {
		const rawAmount = args[0];
		if (!rawAmount) {
			return message.reply('Specify an amount to withdraw, or use `all`.');
		}

		const transaction = await Economy.sequelize.transaction();
		try {
			const account = await Economy.findOne({
				where: { guildId: message.guildId || 'global', userId: message.author.id },
				transaction,
				lock: transaction.LOCK.UPDATE,
			});

			if (!account) {
				await transaction.rollback();
				return message.reply('You do not have an economy account yet.');
			}

			const bank = Number(account.bank);
			const wallet = Number(account.wallet);
			const amount = rawAmount.toLowerCase() === 'all' ? bank : Number(rawAmount);

			if (!Number.isSafeInteger(amount) || amount <= 0) {
				await transaction.rollback();
				return message.reply('Enter a positive whole-number amount, or `all`.');
			}
			if (amount > bank) {
				await transaction.rollback();
				return message.reply(`You only have ${bank} in your bank.`);
			}

			account.bank = bank - amount;
			account.wallet = wallet + amount;
			await account.save({ transaction });
			await transaction.commit();

			return message.reply(`Withdrew ${amount} from your bank to your wallet.`);
		} catch (error) {
			if (!transaction.finished) await transaction.rollback();
			throw error;
		}
	},
};
