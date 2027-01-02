Module.register("faultyNotification", {
	notificationReceived (notification) {
		this.receivedNotifications ??= [];
		this.receivedNotifications.push(notification);
		if (notification === "FOLLOW_UP_SYNC") {
			throw new Error("Test error in notificationReceived");
		}
		return Promise.resolve().then(() => {
			throw new Error("Test error in notificationReceived");
		});
	},

	getDom () {
		return document.createElement("div");
	}
});
