import { expect } from "vitest";

const TEMPERATURE_FIELDS = ["temperature", "minTemperature", "maxTemperature", "feelsLikeTemp"];

export const expectFiniteTemperatureFields = (weatherData) => {
	const weatherObjects = Array.isArray(weatherData) ? weatherData : [weatherData];

	for (const [index, weatherObject] of weatherObjects.entries()) {
		for (const field of TEMPERATURE_FIELDS) {
			const value = weatherObject[field];
			if (value === null || value === undefined) continue;
			expect(Number.isFinite(value), `${field} at index ${index}`).toBe(true);
		}
	}
};
