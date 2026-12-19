/*
 * Starts MagicMirror in Electron with the options matching the current display server.
 * Pass "dev" as argument to start in development mode.
 */
import { spawn } from "node:child_process";
import electron from "electron";
import { osInfo } from "systeminformation";
import Log from "./logger.js";

const { displayServer } = await osInfo();
const isDev = process.argv.includes("dev");

const electronArgs = ["js/electron.mjs"];
const electronEnv = { ...process.env };

// Electron only picks Wayland on its own for XDG_SESSION_TYPE=wayland, not for compositors started from a tty.
if (displayServer === "wayland" || displayServer === "tty") {
	electronArgs.push("--ozone-platform=wayland");
}

if (displayServer === "x11" && !electronEnv.DISPLAY) {
	electronEnv.DISPLAY = ":0";
}

if (isDev) {
	electronArgs.push("dev");
}

Log.info(`Starting MagicMirror${displayServer ? ` (display server: ${displayServer})` : ""}`);

const projectRoot = new URL("..", import.meta.url);
const electronProcess = spawn(electron, electronArgs, {
	cwd: projectRoot,
	env: electronEnv,
	stdio: "inherit"
});

// Stop Electron too when this process is terminated.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
	process.on(signal, () => electronProcess.kill(signal));
}

electronProcess.once("exit", (code) => {
	process.exitCode = code ?? 1;
});
