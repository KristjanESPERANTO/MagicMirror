import { expect } from "playwright/test";
import * as helpers from "./helpers/global-setup.mjs";

describe("Faulty modules", () => {
	let page;

	beforeAll(async () => {
		await helpers.startApplication("tests/configs/faulty_modules.js");
		await helpers.getDocument();
		page = helpers.getPage();
	});

	afterAll(async () => {
		await helpers.stopApplication();
	});

	it("should not stop other modules from starting and receiving notifications", async () => {
		await expect(page.locator(".notificationList .module-content")).toHaveText("ALL_MODULES_STARTED MODULE_DOM_CREATED DOM_OBJECTS_CREATED");
	});

	it.each(["FOLLOW_UP_SYNC", "FOLLOW_UP_ASYNC"])("should isolate notification errors for %s", async (notification) => {
		const pageErrors = [];
		const onPageError = (error) => pageErrors.push(error.message);
		page.on("pageerror", onPageError);

		try {
			const { faultyNotifications, followingNotifications } = await page.evaluate(async (name) => {
				const sender = MM.getModules().find((module) => module.name === "faultyHeader");
				MM.sendNotification(name, null, sender);
				await Promise.resolve();
				const faulty = MM.getModules().find((module) => module.name === "faultyNotification");
				const following = MM.getModules().find((module) => module.name === "notificationList");
				return { faultyNotifications: faulty.receivedNotifications, followingNotifications: following.notifications };
			}, notification);

			expect(faultyNotifications).toContain(notification);
			expect(followingNotifications).toContain(notification);
			expect(pageErrors).toEqual([]);
		} finally {
			page.off("pageerror", onPageError);
		}
	});

	it("should render and update content when the header fails", async () => {
		const content = page.locator(".faultyHeader .module-content");
		const header = page.locator(".faultyHeader .module-header");
		await expect(content).toHaveText("Module content 1");
		await expect(header).toBeHidden();

		await page.evaluate(() => MM.updateDom(MM.getModules().find((module) => module.name === "faultyHeader"), 0));
		await expect(content).toHaveText("Module content 2");

		await page.evaluate(() => {
			const module = MM.getModules().find((item) => item.name === "faultyHeader");
			module.getHeader = () => "Restored header";
			return MM.updateDom(module, 0);
		});
		await expect(content).toHaveText("Module content 3");
		await expect(header).toHaveText("Restored header");
		await expect(header).toBeVisible();
	});
});
