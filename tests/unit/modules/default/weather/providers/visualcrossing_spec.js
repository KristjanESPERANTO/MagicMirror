import multiweather from "multiweather";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const BASE_URL = "https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/*";
const server = setupServer();

let VisualCrossingProvider;

beforeAll(async () => {
	server.listen({ onUnhandledRequest: "error" });
	({ default: VisualCrossingProvider } = await import("../../../../../../defaultmodules/weather/providers/visualcrossing"));
});

afterEach(() => {
	server.resetHandlers();
	vi.restoreAllMocks();
});

afterAll(() => server.close());

const fetchOnce = (provider) => {
	provider.initialize();
	multiweather.settings.cache.enabled = false;
	return new Promise((resolve, reject) => {
		provider.setCallbacks(
			(data) => {
				provider.stop();
				resolve(data);
			},
			(error) => {
				provider.stop();
				reject(new Error(error.message));
			}
		);
		provider.start();
	});
};

describe("VisualCrossingProvider", () => {
	it("maps current weather and passes an optional API key", async () => {
		let requestUrl;
		server.use(http.get(BASE_URL, ({ request }) => {
			requestUrl = new URL(request.url);
			return HttpResponse.json({
				timezone: "Europe/Amsterdam",
				tzoffset: 1,
				currentConditions: {
					datetime: "12:00:00",
					datetimeEpoch: Date.parse("2027-01-02T12:00:00Z") / 1000,
					icon: "rain",
					temp: 8,
					feelslike: 5,
					dew: 6,
					humidity: 80,
					pressure: 1015,
					windspeed: 18,
					windgust: 36,
					winddir: 270,
					cloudcover: 90,
					visibility: 8,
					uvindex: 1,
					precip: 1.2,
					precipprob: 70,
					preciptype: ["rain"]
				}
			});
		}));

		const provider = new VisualCrossingProvider({
			lat: 52.368,
			lon: 4.904,
			apiKey: "visual-key",
			type: "current",
			updateInterval: 60000
		});
		const result = await fetchOnce(provider);

		expect(requestUrl.searchParams.get("key")).toBe("visual-key");
		expect(result).toMatchObject({
			temperature: 8,
			feelsLikeTemp: 5,
			windSpeed: 5,
			windFromDirection: 270,
			weatherType: "day-rain",
			precipitationAmount: 1.2,
			precipitationUnits: "mm"
		});
		expect(result.date).toBeInstanceOf(Date);
		expect(provider.locationName).toBe("Europe/Amsterdam");
	});

	it("limits and maps daily forecasts", async () => {
		server.use(http.get(BASE_URL, () => HttpResponse.json({
			timezone: "Europe/Amsterdam",
			tzoffset: 1,
			days: [
				{ datetime: "2027-01-02", icon: "rain", tempmin: 2, tempmax: 8, feelslikemax: 6, humidity: 85, windspeed: 18, winddir: 220, precip: 4, precipprob: 80, preciptype: ["rain"], sunriseEpoch: 1767338400, sunsetEpoch: 1767367200, hours: [] },
				{ datetime: "2027-01-03", icon: "partly-cloudy-day", tempmin: 1, tempmax: 7, feelslikemax: 5, humidity: 75, windspeed: 14, winddir: 180, precip: 0.5, precipprob: 20, preciptype: ["rain"], hours: [] },
				{ datetime: "2027-01-04", icon: "clear-day", tempmin: 0, tempmax: 6, feelslikemax: 4, humidity: 70, windspeed: 10, winddir: 160, precip: 0, precipprob: 0, hours: [] }
			]
		})));

		const provider = new VisualCrossingProvider({ lat: 52.368, lon: 4.904, type: "forecast", maxNumberOfDays: 2, updateInterval: 60000 });
		const result = await fetchOnce(provider);

		expect(result).toHaveLength(2);
		expect(result[0]).toMatchObject({
			minTemperature: 2,
			maxTemperature: 8,
			temperature: 5,
			weatherType: "day-rain",
			precipitationAmount: 4
		});
		expect(result[0].date).toBeInstanceOf(Date);
	});

	it("returns only future hourly entries up to maxEntries and remains stopped", async () => {
		const now = Date.now();
		const hour = (offset, temp) => ({
			datetime: new Date(now + offset * 3600000).toISOString().slice(11, 19),
			datetimeEpoch: Math.floor((now + offset * 3600000) / 1000),
			icon: "clear-day",
			temp,
			feelslike: temp,
			humidity: 60,
			windspeed: 7.2,
			winddir: 90,
			precip: 0,
			precipprob: 0,
			preciptype: []
		});

		server.use(http.get(BASE_URL, () => HttpResponse.json({
			timezone: "Europe/Amsterdam",
			tzoffset: 1,
			days: [{ datetime: "2027-01-02", icon: "clear-day", tempmin: 0, tempmax: 5, hours: [hour(-1, 1), hour(1, 2), hour(2, 3), hour(3, 4)] }]
		})));

		const provider = new VisualCrossingProvider({ lat: 52.368, lon: 4.904, type: "hourly", maxEntries: 2, updateInterval: 60000 });
		const result = await fetchOnce(provider);

		expect(result).toHaveLength(2);
		expect(result.every((item) => item.date > new Date(now))).toBe(true);
		expect(result.map((item) => item.temperature)).toEqual([2, 3]);
		expect(provider.active).toBe(false);
		expect(provider.timer).toBeNull();
	});
});
