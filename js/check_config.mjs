import "./alias-resolver.mjs";
import Log from "./logger.mjs";
import { loadConfig, ConfigError } from "./utils.mjs";

try {
	loadConfig();
} catch (error) {
	if (error instanceof ConfigError) {
		Log.error(error.message);
	} else {
		const message = error instanceof Error ? error.message : String(error);
		Log.error(`Unexpected error: ${message}`);
	}
	process.exit(1);
}
