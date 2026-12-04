import fs from "node:fs";
import { ConfigError, loadConfig, resolveModuleConfigs } from "../../../js/utils.mjs";
import Log from "../../../js/logger.js";

const loadConfigWithModules = (modules) => {
	const previousConfigurationFile = global.configuration_file;
	global.configuration_file = `${process.cwd()}/tests/configs/modules-test.js`;
	vi.spyOn(fs, "readFileSync").mockImplementationOnce(() => `module.exports = { modules: ${JSON.stringify(modules)} };`);

	try {
		return loadConfig();
	} finally {
		if (previousConfigurationFile === undefined) {
			delete global.configuration_file;
		} else {
			global.configuration_file = previousConfigurationFile;
		}
	}
};

const expectConfigErrorForModules = (modules, message) => {
	expect(() => {
		loadConfigWithModules(modules);
	}).toThrow(expect.objectContaining({
		name: ConfigError.name,
		message: expect.stringContaining(message)
	}));
	expect(process.exit).not.toHaveBeenCalled();
};

describe("utils", () => {
	let originalReadFileSync;

	beforeEach(() => {
		originalReadFileSync = fs.readFileSync;

		vi.spyOn(fs, "readFileSync").mockImplementation((fileName, ...args) => {
			if (fileName === "index.html") {
				return "<div class=\"region top_bar\"></div>\n<div class=\"region lower_third\"></div>";
			}

			return originalReadFileSync.call(fs, fileName, ...args);
		});

		vi.spyOn(fs, "writeFileSync").mockImplementation(() => {});
		vi.spyOn(Log, "info").mockImplementation(() => {});
		vi.spyOn(Log, "warn").mockImplementation(() => {});
		vi.spyOn(Log, "error").mockImplementation(() => {});
		vi.spyOn(process, "exit").mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("accepts valid module entries", () => {
		expect(() => {
			loadConfigWithModules([
				{ module: "clock", position: "top_bar" },
				{ module: "newsfeed" }
			]);
		}).not.toThrow();
		expect(Log.error).not.toHaveBeenCalled();
	});

	it("keeps config __dirname relative to the process working directory", () => {
		const previousConfigurationFile = global.configuration_file;
		const configFilename = `${process.cwd()}/tests/configs/dirname-test.js`;
		global.configuration_file = configFilename;
		vi.spyOn(fs, "readFileSync").mockImplementationOnce(() => "module.exports = { modules: [], configDir: __dirname };");

		try {
			expect(loadConfig().fullConf.configDir).toBe(".");
		} finally {
			if (previousConfigurationFile === undefined) {
				delete global.configuration_file;
			} else {
				global.configuration_file = previousConfigurationFile;
			}
		}
	});

	it("throws when modules is not an array", () => {
		expectConfigErrorForModules("not-an-array", "modules must be an array");
		expect(Log.error).not.toHaveBeenCalled();
	});

	it("throws when module field is missing or not a string", () => {
		expectConfigErrorForModules([{ module: 123, position: "top_bar" }], "module: must be a string");
		expect(Log.error).not.toHaveBeenCalled();
	});

	it("warns for unknown positions without exiting", () => {
		expect(() => {
			loadConfigWithModules([{ module: "clock", position: "made_up_region" }]);
		}).not.toThrow();
		expect(process.exit).not.toHaveBeenCalled();
		expect(Log.warn).toHaveBeenCalled();
		expect(Log.warn.mock.calls[0][0]).toContain("uses unknown position");
	});

	it("reports config lint errors before evaluating the config", () => {
		const previousConfigurationFile = global.configuration_file;
		const configFilename = `${process.cwd()}/tests/configs/invalid-test.js`;
		global.configuration_file = configFilename;
		vi.spyOn(fs, "readFileSync").mockImplementationOnce(() => "module.exports = { modules: [ };");

		try {
			expect(() => loadConfig()).toThrow(/Line 1 column 31/);
		} finally {
			if (previousConfigurationFile === undefined) {
				delete global.configuration_file;
			} else {
				global.configuration_file = previousConfigurationFile;
			}
		}
	});

	it("merges extracted module defaults on the server", () => {
		const originalRootPath = global.root_path;
		global.root_path = process.cwd();

		try {
			const config = resolveModuleConfigs({
				modules: [
					{
						module: "updatenotification",
						configDeepMerge: true,
						config: {
							updateInterval: 1000,
							ignoreModules: ["MMM-Test"]
						}
					}
				]
			});

			expect(config.modules[0].config.updateInterval).toBe(1000);
			expect(config.modules[0].config.refreshInterval).toBe(24 * 60 * 60 * 1000);
			expect(config.modules[0].config.ignoreModules).toEqual(["MMM-Test"]);
			expect(config.modules[0].config.updates).toEqual([]);
		} finally {
			global.root_path = originalRootPath;
		}
	});

	it("warns when a module has no server-side defaults", () => {
		const originalRootPath = global.root_path;
		global.root_path = process.cwd();

		try {
			resolveModuleConfigs({ modules: [{ module: "not-migrated" }] });
			expect(Log.warn).toHaveBeenCalledWith("Module not-migrated does not load its configuration from the server. Extract its defaults to defaults.mjs.");
		} finally {
			global.root_path = originalRootPath;
		}
	});
});
