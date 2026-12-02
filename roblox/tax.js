const { SlashCommandBuilder, MessageFlags } = require('discord.js');

const EXCHANGE_RATE_API = 'https://open.er-api.com/v6/latest';
const MAX_AMOUNT = 1_000_000_000_000;

function isCurrencyCode(value) {
	return /^[A-Z]{3}$/.test(value);
}

function formatCurrency(value, currency) {
	return new Intl.NumberFormat('en-US', {
		style: 'currency',
		currency,
	}).format(value);
}

function roundCurrency(value, currency) {
	const digits = new Intl.NumberFormat('en-US', {
		style: 'currency',
		currency,
	}).resolvedOptions().maximumFractionDigits;
	const factor = 10 ** digits;
	return Math.round((value + Number.EPSILON) * factor) / factor;
}

async function getExchangeRate(fromCurrency, toCurrency) {
	const response = await fetch(`${EXCHANGE_RATE_API}/${encodeURIComponent(fromCurrency)}`, {
		signal: AbortSignal.timeout(10_000),
	});
	if (!response.ok) {
		throw new Error(`Exchange-rate service returned HTTP ${response.status}.`);
	}

	const data = await response.json();
	const rate = data.rates?.[toCurrency];
	if (data.result !== 'success' || typeof rate !== 'number' || !Number.isFinite(rate)) {
		throw new Error(`No exchange rate is available for ${fromCurrency} to ${toCurrency}.`);
	}

	return { rate, updatedAt: data.time_last_update_utc };
}

module.exports = {
	deferReplyOptions: { flags: MessageFlags.Ephemeral },
	data: new SlashCommandBuilder()
		.setName('tax')
		.setDescription('Estimate PayPal or crypto sale fees and proceeds; does not calculate taxes.')
		.addSubcommand(subcommand => subcommand
			.setName('paypal')
			.setDescription('Estimate PayPal fees using the rates from your transaction.')
			.addNumberOption(option => option
				.setName('amount')
				.setDescription('Gross amount charged to the buyer.')
				.setMinValue(0.01)
				.setMaxValue(MAX_AMOUNT)
				.setRequired(true))
			.addStringOption(option => option
				.setName('currency')
				.setDescription('Three-letter ISO currency code for the transaction.')
				.setMinLength(3)
				.setMaxLength(3)
				.setRequired(true))
			.addNumberOption(option => option
				.setName('fee-percent')
				.setDescription('PayPal percentage fee for your account and transaction.')
				.setMinValue(0)
				.setMaxValue(100)
				.setRequired(true))
			.addNumberOption(option => option
				.setName('fixed-fee')
				.setDescription('PayPal fixed fee in the transaction currency.')
				.setMinValue(0)
				.setMaxValue(MAX_AMOUNT)
				.setRequired(true))
			.addStringOption(option => option
				.setName('output-currency')
				.setDescription('Optional currency for converted totals.')
				.setMinLength(3)
				.setMaxLength(3)))
		.addSubcommand(subcommand => subcommand
			.setName('crypto')
			.setDescription('Estimate crypto sale proceeds and gain/loss from actual amounts.')
			.addNumberOption(option => option
				.setName('sale-proceeds')
				.setDescription('Fiat value received from the sale, before fees.')
				.setMinValue(0.01)
				.setMaxValue(MAX_AMOUNT)
				.setRequired(true))
			.addNumberOption(option => option
				.setName('cost-basis')
				.setDescription('Your purchase cost for the crypto, in the same currency.')
				.setMinValue(0)
				.setMaxValue(MAX_AMOUNT)
				.setRequired(true))
			.addStringOption(option => option
				.setName('currency')
				.setDescription('Three-letter ISO currency code for your amounts.')
				.setMinLength(3)
				.setMaxLength(3)
				.setRequired(true))
			.addNumberOption(option => option
				.setName('exchange-fee')
				.setDescription('Actual exchange/trading fee in the same currency (default 0).')
				.setMinValue(0)
				.setMaxValue(MAX_AMOUNT))
			.addNumberOption(option => option
				.setName('network-fee')
				.setDescription('Network fee converted to the same currency (default 0).')
				.setMinValue(0)
				.setMaxValue(MAX_AMOUNT))
			.addStringOption(option => option
				.setName('output-currency')
				.setDescription('Optional currency for converted totals.')
				.setMinLength(3)
				.setMaxLength(3))),

	async execute(interaction) {
		const subcommand = interaction.options.getSubcommand();
		const currency = interaction.options.getString('currency').trim().toUpperCase();
		const outputCurrency = (interaction.options.getString('output-currency') || currency)
			.trim()
			.toUpperCase();

		if (!isCurrencyCode(currency) || !isCurrencyCode(outputCurrency)) {
			return interaction.editReply('Use three-letter ISO currency codes, such as USD, EUR, or JPY.');
		}

		try {
			let lines;
			if (subcommand === 'paypal') {
				const amount = interaction.options.getNumber('amount');
				const feePercent = interaction.options.getNumber('fee-percent');
				const fixedFee = interaction.options.getNumber('fixed-fee');
				const processingFee = roundCurrency(amount * feePercent / 100 + fixedFee, currency);
				const netProceeds = roundCurrency(amount - processingFee, currency);

				lines = [
					'**PayPal processing estimate**',
					`Gross amount: ${formatCurrency(amount, currency)}`,
					`Processing fee: ${formatCurrency(processingFee, currency)} (${feePercent}% + ${formatCurrency(fixedFee, currency)})`,
					`Net after fee: ${formatCurrency(netProceeds, currency)}`,
					'Taxes are not included. Enter the fee rate and fixed fee shown for your PayPal account and transaction.',
				];

				if (outputCurrency !== currency) {
					const quote = await getExchangeRate(currency, outputCurrency);
					lines.push(
						`Converted net: ${formatCurrency(roundCurrency(netProceeds * quote.rate, outputCurrency), outputCurrency)}`,
						`FX rate: 1 ${currency} = ${quote.rate} ${outputCurrency} (updated ${quote.updatedAt || 'time unavailable'}).`
					);
				}
			} else {
				const saleProceeds = interaction.options.getNumber('sale-proceeds');
				const costBasis = interaction.options.getNumber('cost-basis');
				const exchangeFee = interaction.options.getNumber('exchange-fee') ?? 0;
				const networkFee = interaction.options.getNumber('network-fee') ?? 0;
				const totalFees = roundCurrency(exchangeFee + networkFee, currency);
				const netProceeds = roundCurrency(saleProceeds - totalFees, currency);
				const gainOrLoss = roundCurrency(netProceeds - costBasis, currency);

				lines = [
					'**Crypto sale estimate**',
					`Sale proceeds: ${formatCurrency(saleProceeds, currency)}`,
					`Exchange and network fees: ${formatCurrency(totalFees, currency)}`,
					`Net proceeds after fees: ${formatCurrency(netProceeds, currency)}`,
					`Cost basis: ${formatCurrency(costBasis, currency)}`,
					`Gain/loss after fees: ${formatCurrency(gainOrLoss, currency)}`,
					'Uses the actual amounts you entered; tax treatment and reportable gain can vary by jurisdiction.',
				];

				if (outputCurrency !== currency) {
					const quote = await getExchangeRate(currency, outputCurrency);
					lines.push(
						`Converted net proceeds: ${formatCurrency(roundCurrency(netProceeds * quote.rate, outputCurrency), outputCurrency)}`,
						`Converted gain/loss: ${formatCurrency(roundCurrency(gainOrLoss * quote.rate, outputCurrency), outputCurrency)}`,
						`FX rate: 1 ${currency} = ${quote.rate} ${outputCurrency} (updated ${quote.updatedAt || 'time unavailable'}).`
					);
				}
			}

			return interaction.editReply(lines.join('\n'));
		} catch (error) {
			console.error('Tax calculator failed:', error);
			return interaction.editReply('The calculation could not be completed. Check the currency codes and try again.');
		}
	},
};