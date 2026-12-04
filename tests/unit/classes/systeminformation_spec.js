const { default: SystemInformation } = await import("../../../js/systeminformation.mjs");

describe("SystemInformation", () => {
	it("should output system information", async () => {
		await expect(SystemInformation()).resolves.toContain("platform: linux");
	});
});
