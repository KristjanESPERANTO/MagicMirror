import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import NewsfeedFetcher from "../../../../../defaultmodules/newsfeed/newsfeedfetcher.js";

const xmlContent = fs.readFileSync(path.resolve(import.meta.dirname, "../../../../mocks/newsfeed_test.xml"), "utf8");

/**
 * Emit a mock RSS response on the fetcher's internal HTTPFetcher instance and
 * wait for the items to be parsed. No real HTTP request is made.
 * @param {NewsfeedFetcher} fetcher - The fetcher instance to feed the response to.
 * @param {Buffer|string} [xml] - Optional XML content; defaults to the shared test fixture.
 * @returns {Promise<object[]>} Parsed items
 */
const feedResponse = (fetcher, xml = xmlContent) => {
	return new Promise((resolve) => {
		fetcher.onReceive(() => resolve(fetcher.items));
		fetcher.httpFetcher.emit("response", { body: Readable.from([xml]) });
	});
};

/**
 * Wrap minimal RSS XML around one or more <item> strings.
 * @param {string} itemsXml - One or more serialized RSS <item> elements.
 * @returns {string} A complete RSS 2.0 feed string.
 */
const rss = (itemsXml) => {
	return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Test</title>${itemsXml}</channel></rss>`;
};

/**
 * Builds a minimal RSS <item> XML string with the given field values.
 * @param {object} [options] - Field values for the item.
 * @param {string} [options.title] - Item title.
 * @param {string} [options.link] - Item URL.
 * @param {string} [options.pubDate] - Publication date string.
 * @param {string} [options.description] - Item description.
 * @returns {string} Serialized RSS <item> element.
 */
const makeItem = ({ title = "Test title", link = "https://example.com/article", pubDate = "Mon, 01 Jan 2024 12:00:00 +0000", description = "Test description" } = {}) => {
	return `<item>
		<title>${title}</title>
		<link>${link}</link>
		<pubDate>${pubDate}</pubDate>
		<description>${description}</description>
	</item>`;
};

// Response body that delivers `head`, then waits until the test resumes or breaks the download.
const pausedBody = (head) => {
	const paused = Promise.withResolvers();
	const rest = Promise.withResolvers();
	const body = Readable.from((async function *() {
		yield head;
		paused.resolve();
		yield await rest.promise;
	})());
	// setImmediate lets the delivered chunk get through the parser first.
	const reached = paused.promise.then(() => new Promise((resolve) => setImmediate(resolve)));
	return { body, reached, resume: rest.resolve, fail: rest.reject };
};

describe("NewsfeedFetcher", () => {
	describe("Feed parsing", () => {
		it("parses all items from the test fixture", async () => {
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			const items = await feedResponse(fetcher);

			expect(items).toHaveLength(10);
		});

		it("parses title, url, pubdate and description from each item", async () => {
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			const items = await feedResponse(fetcher);
			const item = items[0];

			expect(item.title).toBe("QPanel 0.13.0");
			expect(item.url).toBe("https://rodrigoramirez.com/qpanel-0-13-0/");
			expect(item.pubdate).toBe("2016-09-20T11:16:08.000Z");
			expect(typeof item.description).toBe("string");
			expect(item.description.length).toBeGreaterThan(0);
		});

		it("strips HTML tags from description", async () => {
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			const items = await feedResponse(fetcher);

			for (const item of items) {
				expect(item.description).not.toMatch(/<[^>]+>/);
			}
		});

		it("defaults to an empty description when an Atom entry has no summary content", async () => {
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			const feed = `
				<feed xmlns="http://www.w3.org/2005/Atom">
					<entry>
						<title>No summary</title>
						<summary type="text"></summary>
						<updated>2026-09-14T12:00:00Z</updated>
					</entry>
				</feed>`;
			const items = await feedResponse(fetcher, feed);

			expect(items).toHaveLength(1);
			expect(items[0].description).toBe("");
		});

		it("generates a stable sha256 hash for each item", async () => {
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			const items = await feedResponse(fetcher);

			const hashes = items.map((i) => i.hash);
			const uniqueHashes = new Set(hashes);
			expect(uniqueHashes.size).toBe(items.length);
			for (const hash of hashes) {
				expect(hash).toMatch(/^[0-9a-f]{64}$/);
			}
		});

		it("discards items without a title", async () => {
			const xml = rss(makeItem({ title: "" }) + makeItem());
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			const items = await feedResponse(fetcher, xml);

			expect(items).toHaveLength(1);
		});

		it("discards items without a pubDate", async () => {
			const xml = rss(makeItem({ pubDate: "" }) + makeItem());
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			const items = await feedResponse(fetcher, xml);

			expect(items).toHaveLength(1);
		});

		it("parses CET dates and skips unparsable ones without dropping the rest", async () => {
			const xml = rss(
				makeItem({ title: "CET", pubDate: "Wed, 09 Dec 2026 15:11:16 CET" })
				+ makeItem({ title: "Unparsable", pubDate: "1862-06-01T12:00:00-04:56:02" })
				+ makeItem({ title: "Standard", pubDate: "Wed, 09 Dec 2026 14:11:16 +0000" })
			);
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			const items = await feedResponse(fetcher, xml);

			expect(items.map((item) => item.title)).toEqual(["CET", "Standard"]);
			expect(items.map((item) => item.pubdate)).toEqual(["2026-12-09T14:11:16.000Z", "2026-12-09T14:11:16.000Z"]);
		});

		it("calls onError callback when feed XML is malformed", async () => {
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			const errorInfo = await new Promise((resolve) => {
				fetcher.onError((_f, info) => resolve(info));
				fetcher.httpFetcher.emit("response", { body: Readable.from(["this is not xml at all <<<"]) });
			});

			expect(errorInfo).toHaveProperty("errorType", "PARSE_ERROR");
		});

		it("calls onError callback when HTTP error is emitted", async () => {
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			const errorInfo = await new Promise((resolve) => {
				fetcher.onError((_f, info) => resolve(info));
				fetcher.httpFetcher.emit("error", { message: "404", translationKey: "MODULE_ERROR_CLIENT_ERROR" });
			});

			expect(errorInfo).toHaveProperty("translationKey", "MODULE_ERROR_CLIENT_ERROR");
		});
	});

	describe("TTL handling", () => {
		it("increases reloadInterval when feed TTL is larger", async () => {
			const initialInterval = 60000;
			const ttlMinutes = 120;
			const xml = rss(`<ttl>${ttlMinutes}</ttl>${makeItem()}`);
			const fetcher = new NewsfeedFetcher("http://test.example/feed", initialInterval, "UTF-8", false);
			await feedResponse(fetcher, xml);

			expect(fetcher.httpFetcher.reloadInterval).toBe(ttlMinutes * 60 * 1000);
		});

		it("does not decrease reloadInterval when feed TTL is smaller", async () => {
			const initialInterval = 10 * 60 * 1000; // 10 min
			const ttlMinutes = 1; // 1 min — smaller
			const xml = rss(`<ttl>${ttlMinutes}</ttl>${makeItem()}`);
			const fetcher = new NewsfeedFetcher("http://test.example/feed", initialInterval, "UTF-8", false);
			await feedResponse(fetcher, xml);

			expect(fetcher.httpFetcher.reloadInterval).toBe(initialInterval);
		});

		it("caps TTL at 24 hours", async () => {
			const xml = rss(`<ttl>99999</ttl>${makeItem()}`);
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			await feedResponse(fetcher, xml);

			expect(fetcher.httpFetcher.reloadInterval).toBe(24 * 60 * 60 * 1000);
		});
	});

	describe("setReloadInterval", () => {
		it("decreases interval when new value is smaller", () => {
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			fetcher.setReloadInterval(30000);

			expect(fetcher.httpFetcher.reloadInterval).toBe(30000);
		});

		it("does not increase interval", () => {
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			fetcher.setReloadInterval(120000);

			expect(fetcher.httpFetcher.reloadInterval).toBe(60000);
		});

		it("ignores values below 1000 ms", () => {
			const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
			fetcher.setReloadInterval(500);

			expect(fetcher.httpFetcher.reloadInterval).toBe(60000);
		});
	});

	it("uses allowedBasicHtmlTags from the fifth constructor argument", async () => {
		const xml = rss(makeItem({ title: "<![CDATA[<em>Test</em> title]]>" }));
		const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false, ["em"]);
		const items = await feedResponse(fetcher, xml);

		expect(items[0].title).toBe("<em>Test</em> title");
	});

	it("keeps article URLs direct and omits the removed proxy metadata", async () => {
		const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
		const items = await feedResponse(fetcher);

		expect(items).toHaveLength(10);
		for (const item of items) {
			expect(item.url).toMatch(/^https?:\/\//);
			expect(item.url).not.toContain("/cors?url=");
			expect(item).not.toHaveProperty("useCorsProxy");
		}
	});

	it("keeps the previous items while an update is still downloading", async () => {
		const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
		await feedResponse(fetcher);
		const xml = xmlContent.replace("<title>QPanel 0.13.0</title>", "<title>QPanel 0.14.0</title>");
		const split = xml.indexOf("</item>") + "</item>".length;
		const download = pausedBody(xml.slice(0, split));
		const received = new Promise((resolve) => fetcher.onReceive(() => resolve(fetcher.items)));

		fetcher.httpFetcher.emit("response", { body: download.body });
		await download.reached;
		const titlesDuringDownload = fetcher.items.map((item) => item.title);
		download.resume(xml.slice(split));
		const updatedItems = await received;

		expect(titlesDuringDownload).toHaveLength(10);
		expect(titlesDuringDownload[0]).toBe("QPanel 0.13.0");
		expect(updatedItems).toHaveLength(10);
		expect(updatedItems[0].title).toBe("QPanel 0.14.0");
	});

	it("keeps the previous items when the download breaks off", async () => {
		const fetcher = new NewsfeedFetcher("http://test.example/feed", 60000, "UTF-8", false);
		const previousItems = [...await feedResponse(fetcher)];
		const download = pausedBody(xmlContent.slice(0, xmlContent.indexOf("</item>") + "</item>".length));
		const error = new Promise((resolve) => fetcher.onError((_fetcher, info) => resolve(info)));

		fetcher.httpFetcher.emit("response", { body: download.body });
		await download.reached;
		download.fail(new Error("connection reset"));

		await expect(error).resolves.toMatchObject({ errorType: "PARSE_ERROR" });
		expect(fetcher.items).toEqual(previousItems);
	});
});
