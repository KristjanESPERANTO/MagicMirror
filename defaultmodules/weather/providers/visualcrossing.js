import { createRequire } from "node:module";
import Log from "logger";
import multiweather from "multiweather";
import { validateAndRoundCoordinates } from "../provider-utils.js";
import WeatherProvider from "../weatherprovider.js";

const requireFromMultiweather = createRequire(import.meta.resolve("multiweather"));
const multiweatherLogger = requireFromMultiweather("anyhow");
const PROVIDER_NAME = "visualcrossing";
const ERROR_TRANSLATION_KEY = "MODULE_ERROR_UNSPECIFIED";

const ICON_MAP = {
	clear: ["day-sunny", "night-clear"],
	"mostly-clear": ["day-cloudy", "night-alt-cloudy"],
	"partly-cloudy": ["day-cloudy", "night-alt-cloudy"],
	cloudy: ["cloudy", "cloudy"],
	fog: ["day-fog", "night-fog"],
	drizzle: ["day-sprinkle", "night-sprinkle"],
	rain: ["day-rain", "night-rain"],
	"heavy-rain": ["rain", "rain"],
	sleet: ["day-sleet", "night-sleet"],
	snow: ["day-snow", "night-snow"],
	"heavy-snow": ["snow", "snow"],
	thunderstorm: ["day-thunderstorm", "night-thunderstorm"],
	windy: ["strong-wind", "strong-wind"]
};

/** Weather provider backed by the multiweather Visual Crossing adapter. */
class VisualCrossingProvider extends WeatherProvider {

	/**
	 * Creates a Visual Crossing provider.
	 * @param {object} config The provider configuration.
	 */
	constructor (config) {
		super();
		this.config = {
			lat: 0,
			lon: 0,
			apiKey: "",
			type: "current",
			maxNumberOfDays: 5,
			maxEntries: 5,
			updateInterval: 10 * 60 * 1000,
			...config
		};
		this.timer = null;
		this.active = false;
	}

	/** Validates configuration and initializes multiweather. */
	initialize () {
		try {
			validateAndRoundCoordinates(this.config);
			multiweatherLogger.setOptions({ levels: ["warn", "error"] });
			multiweatherLogger.setup({
				name: "magicmirror",
				log: (level, message) => Log[level](message)
			});
			multiweather.init();
			const settings = multiweather.getProviderSettings(PROVIDER_NAME);
			settings.secret = this.config.apiKey || null;
		} catch (error) {
			Log.error("[visualcrossing] Initialization failed:", error);
			this.#sendError(error.message);
		}
	}

	/**
	 * Starts periodic updates.
	 * @param {number} [initialDelay] Delay before the first update in milliseconds.
	 */
	start (initialDelay = 0) {
		this.stop();
		this.active = true;
		this.timer = setTimeout(() => this.#update(), initialDelay);
	}

	/** Stops periodic updates. */
	stop () {
		this.active = false;
		if (this.timer) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	}

	/** Fetches and normalizes the configured weather type. */
	async #update () {
		try {
			let data;
			if (this.config.type === "current") {
				const result = await multiweather.now(this.config.lat, this.config.lon, { provider: PROVIDER_NAME });
				this.locationName = result.timezone;
				data = this.#mapCurrent(result);
			} else {
				const days = this.config.type === "hourly"
					? Math.max(1, Math.ceil(this.config.maxEntries / 24) + 1)
					: this.config.maxNumberOfDays;
				const result = await multiweather.forecast(this.config.lat, this.config.lon, Math.min(days, 15), { provider: PROVIDER_NAME });
				this.locationName = result.timezone;
				data = this.config.type === "hourly"
					? this.#mapHourly(result.days, result.fetchedAt)
					: this.#mapForecast(result.days);
			}
			Log.debug(`[visualcrossing] Updated ${this.config.type}${Array.isArray(data) ? ` with ${data.length} entries` : `: ${data.temperature}°C`}`);
			this.onDataCallback?.(data);
		} catch (error) {
			Log.error("[visualcrossing] Update failed:", error);
			this.#sendError(error.message);
		} finally {
			this.timer = this.active ? setTimeout(() => this.#update(), this.config.updateInterval) : null;
		}
	}

	/**
	 * Maps current weather data.
	 * @param {object} data Multiweather current weather data.
	 * @returns {object} MagicMirror weather data.
	 */
	#mapCurrent (data) {
		return {
			...this.#mapWeather(data),
			sunrise: data.sunrise ? new Date(data.sunrise) : null,
			sunset: data.sunset ? new Date(data.sunset) : null
		};
	}

	/**
	 * Maps daily forecast data.
	 * @param {object[]} days Multiweather daily forecasts.
	 * @returns {object[]} MagicMirror daily weather data.
	 */
	#mapForecast (days) {
		return days.slice(0, this.config.maxNumberOfDays).map((day) => ({
			date: new Date(`${day.date}T12:00:00`),
			sunrise: day.sunrise ? new Date(day.sunrise) : null,
			sunset: day.sunset ? new Date(day.sunset) : null,
			temperature: day.temperatureMin + ((day.temperatureMax - day.temperatureMin) / 2),
			minTemperature: day.temperatureMin,
			maxTemperature: day.temperatureMax,
			feelsLikeTemp: day.feelsLikeMax,
			humidity: day.humidity,
			windSpeed: day.windSpeed,
			windFromDirection: day.windDirection,
			weatherType: this.#weatherType(day.condition, true),
			precipitationAmount: day.precipitation,
			precipitationUnits: "mm",
			precipitationProbability: day.precipitationProbability
		}));
	}

	/**
	 * Maps future hourly forecast data.
	 * @param {object[]} days Multiweather daily forecasts.
	 * @param {string} fetchedAt Fetch timestamp used when filtering hours.
	 * @returns {object[]} MagicMirror hourly weather data.
	 */
	#mapHourly (days, fetchedAt) {
		const now = new Date(fetchedAt);
		return days
			.flatMap((day) => day.hours)
			.filter((hour) => new Date(hour.date) > now)
			.slice(0, this.config.maxEntries)
			.map((hour) => this.#mapWeather(hour));
	}

	/**
	 * Maps shared Multiweather weather fields.
	 * @param {object} data Multiweather weather data.
	 * @returns {object} MagicMirror weather data.
	 */
	#mapWeather (data) {
		return {
			date: new Date(data.date),
			temperature: data.temperature,
			feelsLikeTemp: data.feelsLike,
			humidity: data.humidity,
			windSpeed: data.windSpeed,
			windFromDirection: data.windDirection,
			weatherType: this.#weatherType(data.condition, data.isDay),
			precipitationAmount: data.precipitation,
			precipitationUnits: "mm",
			precipitationProbability: data.precipitationProbability
		};
	}

	/**
	 * Maps a Multiweather condition to a Weather Icons class.
	 * @param {string} condition Standardized condition.
	 * @param {boolean} isDay Whether the value represents daytime.
	 * @returns {string|null} Weather Icons class.
	 */
	#weatherType (condition, isDay) {
		return ICON_MAP[condition]?.[isDay ? 0 : 1] ?? null;
	}

	/**
	 * Sends an error to the registered callback.
	 * @param {string} message Error message.
	 */
	#sendError (message) {
		this.onErrorCallback?.({ message, translationKey: ERROR_TRANSLATION_KEY });
	}
}

export default VisualCrossingProvider;
