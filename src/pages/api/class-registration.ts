import type { APIRoute } from "astro";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { sendCrmEvent } from "../../lib/crm";
import { availableClassSlots, reserveClassVisit } from "../../lib/class-calendar";

export const prerender = false;
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
const invitation = (value: string) => {
  const expected = process.env.MKG_CLASS_GIFT_CODE;
  return expected && /^[a-f0-9]{32}$/.test(value) && value.length === expected.length
    && timingSafeEqual(Buffer.from(value), Buffer.from(expected));
};
const booking = z.object({
  invite: z.string(), id: z.uuid(), name: z.string().trim().min(2).max(100),
  email: z.email().max(254), phone: z.string().max(30).optional(),
  role: z.enum(["recipient", "guest"]),
  start: z.iso.datetime().optional(), preference: z.string().trim().max(400).optional(),
  website: z.string().max(0).optional(),
});

export const GET: APIRoute = async ({ request }) => {
  if (!invitation(request.headers.get("X-MKG-Gift") ?? "")) return reply({ error: "Use the link on your gift ticket." }, 404);
  try {
    return reply({ slots: await availableClassSlots() });
  } catch {
    return reply({ slots: [] });
  }
};

export const POST: APIRoute = async ({ request }) => {
  const parsed = booking.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Check your name, email and preferred time." }, 400);
  const { invite, id, name, email, phone, role, start, preference } = parsed.data;
  if (!invitation(invite)) return reply({ error: "Use the link on your gift ticket." }, 404);
  if (role === "recipient" && !start && !preference) return reply({ error: "Choose a time or tell Sean when you are free." }, 400);
  const contact = { name, email, ...(phone ? { phone } : {}) };
  const common = { source: "gift_knife_skills_registration", serviceType: "knife_skills_intensive", contact };
  try {
    const intake = await sendCrmEvent({
      ...common, eventId: "class-gift:" + id, eventType: "booking_request",
      details: { role, party: "Shared Christmas intensive", visit: 1, start, preference, status: "requested" },
    });
    if (!intake.ok) throw new Error("CRM unavailable");
  } catch {
    return reply({ error: "Registration could not be saved. Please try again or call Sean at (305) 909-5773." }, 503);
  }
  if (role === "guest" || !start) return reply({ status: "requested" });
  try {
    const reservation = await reserveClassVisit(invite, start, name);
    if (reservation.status === "booked") {
      try {
        const confirmed = await sendCrmEvent({
          ...common, eventId: "class-gift-confirmed:" + createHash("sha256").update(invite).digest("hex"),
          eventType: "booking_request", details: { role, visit: 1, start: reservation.start, status: "booked" },
        });
        if (!confirmed.ok) console.error("Class booking confirmation could not update CRM.");
      } catch {
        console.error("Class booking confirmation could not update CRM.");
      }
      return reply(reservation);
    }
  } catch {
    console.error("Class booking could not confirm calendar availability.");
  }
  return reply({ status: "requested" });
};
