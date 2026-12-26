import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const modulesDir = join(import.meta.dirname, "../../../modules");

// Plain Node decides CommonJS vs. ESM from the nearest package.json, so the check runs in a child process.
const loadHelperFormat = (helperPath) => {
	const script = `import(${JSON.stringify(pathToFileURL(helperPath).href)}).then((m) => console.log(m.default.name))`;
	return execFileSync(process.execPath, ["-e", script], { encoding: "utf8" }).trim();
};

describe("package scope of the modules folder", () => {
	let moduleDir;

	afterEach(() => {
		if (moduleDir) {
			rmSync(moduleDir, { recursive: true, force: true });
			moduleDir = undefined;
		}
	});

	const createModule = (helperSource, packageJson) => {
		moduleDir = mkdtempSync(join(modulesDir, ".scope-test-"));
		if (packageJson) {
			writeFileSync(join(moduleDir, "package.json"), JSON.stringify(packageJson));
		}
		const helperPath = join(moduleDir, "node_helper.js");
		writeFileSync(helperPath, helperSource);
		return helperPath;
	};

	it("declares CommonJS for third-party modules without their own package.json", () => {
		const { type } = JSON.parse(readFileSync(join(modulesDir, "package.json"), "utf8"));

		expect(type).toBe("commonjs");
	});

	it("loads a CommonJS helper without its own package.json", () => {
		const helperPath = createModule("module.exports = class CjsHelper {};");

		expect(loadHelperFormat(helperPath)).toBe("CjsHelper");
	});

	it("loads an ESM helper that has its own package.json with type module", () => {
		const helperPath = createModule("export default class EsmHelper {}", { type: "module" });

		expect(loadHelperFormat(helperPath)).toBe("EsmHelper");
	});
});
