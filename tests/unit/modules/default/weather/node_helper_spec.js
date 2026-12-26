import { beforeEach, describe, expect, it, vi } from "vitest";
import helper from "../../../../../defaultmodules/weather/node_helper.js";

vi.mock("node_helper", () => ({
	default: { create: (definition) => definition }
}));

vi.mock("logger", () => ({
	default: { log: vi.fn(), warn: vi.fn(), error: vi.fn() }
}));

beforeEach(() => {
	helper.start();
	helper.sendSocketNotification = vi.fn();
});

describe("weather node_helper reconnect handling", () => {
	it("re-sends cached weather data when a client reconnects", async () => {
		const instanceId = "weather-current";
		const cachedPayload = {
			instanceId,
			type: "current",
			data: { temperature: 8.5 }
		};

		helper.providers.set(instanceId, { locationName: "Munich, BY" });
		helper.lastData.set(instanceId, cachedPayload);

		await helper.initWeatherProvider({
			weatherProvider: "openmeteo",
			instanceId,
			type: "current"
		});

		expect(helper.sendSocketNotification).toHaveBeenNthCalledWith(1, "WEATHER_INITIALIZED", {
			instanceId,
			locationName: "Munich, BY"
		});
		expect(helper.sendSocketNotification).toHaveBeenNthCalledWith(2, "WEATHER_DATA", cachedPayload);
		expect(helper.sendSocketNotification).toHaveBeenCalledTimes(2);
	});

	it("does not send WEATHER_DATA on reconnect when no cached payload exists", async () => {
		const instanceId = "weather-current";

		helper.providers.set(instanceId, { locationName: "Munich, BY" });

		await helper.initWeatherProvider({
			weatherProvider: "openmeteo",
			instanceId,
			type: "current"
		});

		expect(helper.sendSocketNotification).toHaveBeenCalledWith("WEATHER_INITIALIZED", {
			instanceId,
			locationName: "Munich, BY"
		});
		expect(helper.sendSocketNotification).toHaveBeenCalledTimes(1);
	});

	it("rejects unsupported weather providers before loading a module", async () => {
		await helper.initWeatherProvider({
			weatherProvider: "../../calendar/node_helper",
			instanceId: "weather-current",
			type: "current"
		});

		expect(helper.sendSocketNotification).toHaveBeenCalledWith("WEATHER_ERROR", {
			instanceId: "weather-current",
			error: "Unsupported weather provider: ../../calendar/node_helper"
		});
	});

	it("cleans up provider and cached data when stopping an instance", () => {
		const instanceId = "weather-current";
		const stop = vi.fn();

		helper.providers.set(instanceId, { stop });
		helper.lastData.set(instanceId, {
			instanceId,
			type: "current",
			data: { temperature: 8.5 }
		});

		helper.stopWeatherProvider(instanceId);

		expect(stop).toHaveBeenCalledTimes(1);
		expect(helper.providers.has(instanceId)).toBe(false);
		expect(helper.lastData.has(instanceId)).toBe(false);
	});

	it("handles special instance IDs without prototype-key collisions", async () => {
		const instanceId = "__proto__";
		const cachedPayload = { instanceId, type: "current", data: { temperature: 8.5 } };

		helper.providers.set(instanceId, { locationName: "Munich, BY" });
		helper.lastData.set(instanceId, cachedPayload);

		await helper.initWeatherProvider({ weatherProvider: "openmeteo", instanceId, type: "current" });

		expect(helper.sendSocketNotification).toHaveBeenNthCalledWith(1, "WEATHER_INITIALIZED", {
			instanceId,
			locationName: "Munich, BY"
		});
		expect(helper.sendSocketNotification).toHaveBeenNthCalledWith(2, "WEATHER_DATA", cachedPayload);
	});
});
