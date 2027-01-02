Module.register("faultyHeader", {
	getHeader () {
		throw new Error("Test error in getHeader");
	},

	getDom () {
		this.renderCount = (this.renderCount ?? 0) + 1;
		const content = document.createElement("div");
		content.textContent = `Module content ${this.renderCount}`;
		return content;
	}
});
