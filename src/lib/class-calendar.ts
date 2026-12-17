import { createHash } from "node:crypto";

const twoHours = 2 * 60 * 60 * 1000;
const calendarApi = "https://www.googleapis.com/calendar/v3";
type Slot = { start: string; end: string };

function settings() {
  const { MKG_CLASS_CALENDAR_ID: calendar, MKG_CALENDAR_CLIENT_ID: clientId,
    MKG_CALENDAR_CLIENT_SECRET: clientSecret, MKG_CALENDAR_REFRESH_TOKEN: refreshToken } = process.env;
  return calendar && clientId && clientSecret && refreshToken
    ? { calendar, clientId, clientSecret, refreshToken } : null;
}

async function connect() {
  const config = settings();
  if (!config) return null;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: config.clientId, client_secret: config.clientSecret,
      refresh_token: config.refreshToken, grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Calendar authorization failed.");
  const { access_token: token } = await response.json();
  if (typeof token !== "string") throw new Error("Calendar token missing.");
  const events = "/calendars/" + encodeURIComponent(config.calendar) + "/events";
  async function google(path: string, body?: object) {
    return fetch(calendarApi + path, {
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(5000),
    });
  }
  return { ...config, events, google };
}

const localDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
});
const localZone = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", timeZoneName: "longOffset",
});

export function classVisitWindows(now = new Date()): Slot[] {
  const first = Date.parse(localDay.format(now) + "T00:00:00Z");
  const result: Slot[] = [];
  for (let day = 1; day < 29; day++) {
    const date = new Date(first + day * 86_400_000);
    const weekday = date.getUTCDay();
    const offset = localZone.formatToParts(new Date(date.getTime() + 17 * 3_600_000))
      .find(part => part.type === "timeZoneName")?.value.replace("GMT", "");
    if (!offset) continue;
    const firstHour = weekday === 0 || weekday === 1 ? 9 : 17;
    for (let hour = firstHour; hour <= 20; hour++) {
      const local = date.toISOString().slice(0, 10) + "T" + String(hour).padStart(2, "0") + ":00:00";
      const time = Date.parse(local + offset);
      result.push({ start: new Date(time).toISOString(), end: new Date(time + twoHours).toISOString() });
    }
  }
  return result;
}

async function available(connection: NonNullable<Awaited<ReturnType<typeof connect>>>, slots: Slot[]) {
  if (!slots.length) return [];
  const response = await connection.google("/freeBusy", {
    timeMin: slots[0].start, timeMax: slots.at(-1)!.end, items: [{ id: connection.calendar }],
  });
  if (!response.ok) throw new Error("Calendar availability failed.");
  const { calendars } = await response.json();
  const calendar = calendars?.[connection.calendar];
  if (!Array.isArray(calendar?.busy) || calendar.errors?.length) throw new Error("Calendar availability missing.");
  return slots.filter(slot => !calendar.busy.some((busy: Slot) => Date.parse(busy.start) < Date.parse(slot.end) && Date.parse(busy.end) > Date.parse(slot.start)));
}

export async function availableClassSlots() {
  const connection = await connect();
  return connection ? available(connection, classVisitWindows()) : [];
}

export async function reserveClassVisit(invite: string, start: string, name: string) {
  const connection = await connect();
  if (!connection) return { status: "unavailable" } as const;
  const eventId = createHash("sha256").update("mkg-first-visit:" + invite).digest("hex");
  async function existing() {
    const response = await connection!.google(connection!.events + "/" + eventId);
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) throw new Error("Calendar event lookup failed.");
    const event = await response.json();
    if (event.status === "cancelled" || !event.start?.dateTime) return null;
    return { status: "booked", start: new Date(event.start.dateTime).toISOString() } as const;
  }
  const prior = await existing();
  if (prior) return prior;
  const slot = classVisitWindows().find(candidate => candidate.start === start);
  if (!slot || !(await available(connection, [slot])).length) return { status: "unavailable" } as const;
  const response = await connection.google(connection.events + "?sendUpdates=none", {
    id: eventId,
    summary: "MKG Knife Skills Intensive · Visit 1",
    description: "In-home visit requested by " + name + ". Contact and visit details are in MKG Growth Engine.",
    visibility: "private",
    start: { dateTime: slot.start, timeZone: "America/New_York" },
    end: { dateTime: slot.end, timeZone: "America/New_York" },
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 1440 }, { method: "popup", minutes: 120 }] },
  });
  if (response.status === 409) return (await existing()) ?? { status: "unavailable" } as const;
  if (!response.ok) throw new Error("Calendar event creation failed.");
  return { status: "booked", start: slot.start } as const;
}
