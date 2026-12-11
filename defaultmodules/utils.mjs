/**
 * @typedef {object} TimeConfig
 * @property {string|null} [timezone] Timezone used to format the time.
 * @property {number} [timeFormat] 12-hour or 24-hour time format.
 * @property {boolean} [showPeriod] Whether to show the period indicator.
 * @property {boolean} [showPeriodUpper] Whether to uppercase the period indicator.
 */

/**
 * Format the time according to the config
 * @param {TimeConfig} config The config of the module
 * @param {moment.MomentInput} time time to format
 * @returns {string} The formatted time string
 */
const formatTime = (config, time) => {
	let date = moment(time);

	if (config.timezone) {
		date = date.tz(config.timezone);
	}

	if (config.timeFormat !== 24) {
		if (config.showPeriod) {
			if (config.showPeriodUpper) {
				return date.format("h:mm A");
			} else {
				return date.format("h:mm a");
			}
		} else {
			return date.format("h:mm");
		}
	}

	return date.format("HH:mm");
};

globalThis.formatTime = formatTime;

export { formatTime };
