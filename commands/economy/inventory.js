const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require("discord.js");
const economyModule = require("../../models/economy");

function findEconomyModel(value, seen = new Set()) {
	if (!value || (typeof value !== "object" && typeof value !== "function")) {
		return null;
	}
	if (typeof value.findOne === "function") return value;
	if (seen.has(value)) return null;
	seen.add(value);

	for (const key of ["Economy", "economy", "default", "model"]) {
		const model = findEconomyModel(value[key], seen);
		if (model) return model;
	}
	for (const nested of Object.values(value)) {
		const model = findEconomyModel(nested, seen);
		if (model) return model;
	}
	return null;
}

const Economy = findEconomyModel(economyModule);

function toEntries(value) {
	if (!value) return [];

	if (Array.isArray(value)) {
		return value.map((entry) =>
			typeof entry === "string" ? { name: entry } : entry
		);
	}

	if (typeof value === "object") {
		return Object.entries(value).map(([name, entry]) => {
			if (typeof entry === "number") return { name, quantity: entry };
			if (typeof entry === "string") return { name, quantity: entry };
			return { name, ...(entry || {}) };
		});
	}

	return [];
}

function formatEntries(entries) {
	if (!entries.length) return "None";

	return entries
		.map((entry) => {
			const name = entry.name || entry.item || entry.id || "Unknown item";
			const quantity = entry.quantity ?? entry.amount ?? entry.count;
			return quantity == null ? `• ${name}` : `• ${name} × ${quantity}`;
		})
		.join("\n")
		.slice(0, 1024);
}

module.exports = {
	aliases: ["inv"],
	data: new SlashCommandBuilder()
		.setName("inventory")
		.setDescription("View your owned items, consumables, and badges.")
		.addStringOption((option) =>
			option
				.setName("category")
				.setDescription("Choose which part of your inventory to view.")
				.setRequired(false)
				.addChoices(
					{ name: "Everything", value: "all" },
					{ name: "Items", value: "items" },
					{ name: "Consumables", value: "consumables" },
					{ name: "Badges", value: "badges" }
				)
		),

	async execute(interaction) {
		try {
			if (!interaction.deferred && !interaction.replied) {
				await interaction.deferReply({ flags: MessageFlags.Ephemeral });
			}
			if (!Economy) {
				throw new TypeError("Economy model export does not provide findOne().");
			}

			const account = await Economy.findOne({
				where: { guildId: interaction.guildId || 'global', userId: interaction.user.id },
			});

			if (!account) {
				return interaction.editReply({
					content: "You don't have an economy profile yet.",
				});
			}

			const data = account.get ? account.get({ plain: true }) : account;
			const inventory = data.inventory || {};
			const items = toEntries(data.items ?? inventory.items ?? data.inventory);
			const consumables = toEntries(
				data.consumables ?? inventory.consumables
			);
			const badges = toEntries(data.badges ?? inventory.badges);
			const category = interaction.options.getString("category") || "all";

			const embed = new EmbedBuilder()
				.setColor(0x5865f2)
				.setTitle(`${interaction.user.username}'s Inventory`);

			if (category === "all" || category === "items") {
				embed.addFields({ name: "Items", value: formatEntries(items) });
			}
			if (category === "all" || category === "consumables") {
				embed.addFields({
					name: "Consumables",
					value: formatEntries(consumables),
				});
			}
			if (category === "all" || category === "badges") {
				embed.addFields({ name: "Badges", value: formatEntries(badges) });
			}

			return interaction.editReply({
				embeds: [embed],
			});
		} catch (error) {
			console.error("Inventory command failed:", error);
			const response = {
				content: "Couldn't load your inventory. Please try again later.",
				flags: MessageFlags.Ephemeral,
			};

			if (interaction.replied || interaction.deferred) return interaction.editReply(response);
			return interaction.reply(response);
		}
	},
};
