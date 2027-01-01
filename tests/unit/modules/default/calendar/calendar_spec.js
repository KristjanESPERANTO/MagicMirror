import moment from "moment-timezone";
import CalendarUtils from "../../../../../defaultmodules/calendar/calendarutils.mjs";

const createElement = () => ({ style: {}, children: [], classList: { add () {} }, appendChild (child) { this.children.push(child); } });

describe("calendar module", () => {
	let calendar;

	const failingCalendar = { url: "https://failing.example.com" };
	const workingCalendar = { url: "https://working.example.com" };
	const receive = (notification, payload) => calendar.socketNotificationReceived(notification, payload);
	const futureEvent = { title: "Event", startDate: String(moment().add(2, "hours").valueOf()), endDate: String(moment().add(3, "hours").valueOf()) };
	const lastRowText = (dom) => {
		const cell = dom.children.at(-1).children[0];
		return cell.textContent || cell.innerHTML;
	};

	beforeEach(async () => {
		vi.resetModules();
		globalThis.moment = moment;
		globalThis.CalendarUtils = CalendarUtils;
		globalThis.config = { language: "en", timeFormat: 24 };
		globalThis.Log = { info: vi.fn(), debug: vi.fn() };
		globalThis.document = { createElement };
		globalThis.Module = { register: (name, definition) => { calendar = definition; } };

		await import("../../../../../defaultmodules/calendar/calendar.js");

		Object.assign(calendar, {
			name: "calendar",
			identifier: "calendar_1",
			data: { index: 0 },
			config: { ...calendar.defaults, calendars: [failingCalendar, workingCalendar] },
			sendNotification: vi.fn(),
			sendSocketNotification: vi.fn(),
			updateDom: vi.fn(),
			translate: (key, vars) => (vars ? `${key}(${vars.ERROR})` : key),
			selfUpdate: vi.fn()
		});
		calendar.start();
	});

	afterEach(() => {
		for (const name of ["moment", "CalendarUtils", "config", "Log", "document", "Module"]) {
			delete globalThis[name];
		}
	});

	it("shows events and a warning when another calendar fails", () => {
		receive("CALENDAR_ERROR", { calendarId: "0:0", error_type: "MODULE_ERROR_UNSPECIFIED" });
		receive("CALENDAR_EVENTS", { calendarId: "0:1", events: [futureEvent], checksum: 1 });

		const dom = calendar.getDom();
		expect(dom.children).toHaveLength(2);
		expect(lastRowText(dom)).toBe("failing.example.com: MODULE_ERROR_UNSPECIFIED");
	});

	it("shows the warning when there are no events", () => {
		receive("CALENDAR_ERROR", { calendarId: "0:0", error_type: "MODULE_ERROR_UNSPECIFIED" });

		const dom = calendar.getDom();
		expect(dom.children).toHaveLength(0);
		expect(dom.innerHTML).toBe("MODULE_CONFIG_ERROR(MODULE_ERROR_UNSPECIFIED)");
	});

	it("removes the warning when the failing calendar recovers", () => {
		receive("CALENDAR_ERROR", { calendarId: "0:0", error_type: "MODULE_ERROR_UNSPECIFIED" });
		receive("CALENDAR_EVENTS", { calendarId: "0:0", events: [futureEvent], checksum: 1 });

		expect(calendar.getDom().children).toHaveLength(1);
	});
});
