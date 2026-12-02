const { Op } = require('sequelize');
const { RolePurchase } = require('../models');

let processing = false;

async function expireRolePurchases(client) {
	if (processing) return;
	processing = true;
	try {
		const now = new Date();
		const expiredPurchases = await RolePurchase.findAll({
			where: { expiresAt: { [Op.lte]: now } },
			order: [['expiresAt', 'ASC']],
			limit: 100,
		});

		for (const purchase of expiredPurchases) {
			try {
				const guild = client.guilds.cache.get(purchase.guildId)
					|| await client.guilds.fetch(purchase.guildId);
				let member;
				try {
					member = await guild.members.fetch(purchase.userId);
				} catch (error) {
					if (error.code === 10007) {
						await purchase.destroy();
						continue;
					}
					throw error;
				}

				const activePurchases = await RolePurchase.count({
					where: {
						guildId: purchase.guildId,
						userId: purchase.userId,
						roleId: purchase.roleId,
						expiresAt: { [Op.gt]: now },
					},
				});
				if (!activePurchases && member.roles.cache.has(purchase.roleId)) {
					await member.roles.remove(purchase.roleId, 'Purchased shop role expired');
				}
				await purchase.destroy();
			} catch (error) {
				console.error(`Failed to expire shop role purchase ${purchase.id}:`, error);
			}
		}
	} catch (error) {
		console.error('Failed to check for expired shop roles:', error);
	} finally {
		processing = false;
	}
}

module.exports = {
	expireRolePurchases,
	start(client) {
		void expireRolePurchases(client);
		const timer = setInterval(() => void expireRolePurchases(client), 60_000);
		timer.unref();
	},
};
