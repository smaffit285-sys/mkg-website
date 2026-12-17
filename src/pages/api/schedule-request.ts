import type { APIRoute } from "astro";
import {
  customerKey, newRequestId, normalizePhone, requestKey, schedulingServices, sendText,
  type ServiceWindowRequest,
} from "../../lib/scheduling";
import { sendCrmEvent } from "../../lib/crm";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const input = await request.json() as Partial<ServiceWindowRequest> & {
      consent?: boolean; eventId?: string; sessionId?: string;
      attribution?: Record<string, unknown>; page?: Record<string, unknown>;
    };
    const customerPhone = normalizePhone(input.customerPhone || "");
    if (!input.name?.trim() || !customerPhone || !input.requestedDay || !["morning", "evening"].includes(input.dayPart || "")) {
      return Response.json({ error: "Name, valid mobile number, requested day, and morning/evening preference are required." }, { status: 400 });
    }
    if (!input.consent) return Response.json({ error: "Text-message consent is required to coordinate a service window." }, { status: 400 });
    const handoff = input.handoff === "pickup" || input.handoff === "pickup_only" || input.handoff === "delivery_only" ? input.handoff : "dropoff";
    const handoffLabel = {pickup:"Pickup and delivery",pickup_only:"Pickup only",delivery_only:"Delivery only",dropoff:"Workshop drop-off and collection"}[handoff];
    if (handoff !== "dropoff" && (!input.address || input.address.trim().length < 8)) {
      return Response.json({ error: "A complete service address is required for pickup or delivery." }, { status: 400 });
    }

    const services = schedulingServices();
    const fallbackBody = [
      "Miami Knife Guy — service-window request",
      `Name: ${input.name.trim()}`,
      `Phone: ${customerPhone}`,
      `Handoff: ${handoffLabel}`,
      input.address ? `Address: ${input.address.trim()}` : "",
      `Preference: ${input.requestedDay}, ${input.dayPart}`,
      input.travelEstimate ? `Travel estimate: ${input.travelEstimate}` : "",
      `Details: ${(input.requestSummary || "Sharpening request").slice(0, 700)}`,
    ].filter(Boolean).join("\n");

    if (!input.eventId) return Response.json({ error: "A booking event ID is required.", fallbackBody }, { status: 400 });
    const crm = await sendCrmEvent({
      eventId: input.eventId,
      eventType: "booking_request",
      source: "website_chatbot_schedule",
      serviceType: "service_window",
      sessionId: input.sessionId,
      contact: {
        name: input.name.trim().slice(0, 100), customerPhone,
        ...(input.address ? { address: input.address.trim().slice(0, 240) } : {}),
      },
      details: {
        handoff, requestedDay: String(input.requestedDay).slice(0, 80), dayPart: input.dayPart,
        travelEstimate: input.travelEstimate?.slice(0, 80),
        requestSummary: String(input.requestSummary || "Sharpening request").slice(0, 1000),
        serviceTextConsent: true,
      },
      attribution: input.attribution,
      page: input.page,
    });
    if (!crm.ok) return Response.json({
      connected: false, fallbackBody,
      error: "Automatic saving is not connected yet. Please open a text to send this request directly to Sean.",
    }, { status: 503 });

    if (!services) return Response.json({
      connected: false,
      fallbackBody,
      message: "Automated scheduling texts are not connected yet. Open a text to send this request directly to Sean.",
    });

    const id = newRequestId();
    const record: ServiceWindowRequest = {
      id,
      name: input.name.trim().slice(0, 100),
      customerPhone,
      address: input.address?.trim().slice(0, 240),
      handoff,
      requestedDay: String(input.requestedDay).slice(0, 80),
      dayPart: input.dayPart as "morning" | "evening",
      requestSummary: String(input.requestSummary || "Sharpening request").slice(0, 1000),
      travelEstimate: input.travelEstimate?.slice(0, 80),
      status: "awaiting_sean",
      createdAt: new Date().toISOString(),
    };
    await services.redis.set(requestKey(id), record, { ex: 60 * 60 * 24 * 7 });
    await services.redis.set(customerKey(customerPhone), id, { ex: 60 * 60 * 24 * 7 });

    const ownerMessage = [
      `MKG ${id} — new service request`,
      `${record.name} · ${record.customerPhone}`,
      `${handoffLabel.toUpperCase()}${record.handoff !== "dropoff" ? ` · ${record.address}` : ""}`,
      `${record.requestedDay} · ${record.dayPart.toUpperCase()}`,
      record.travelEstimate ? `Travel: ${record.travelEstimate}` : "",
      record.requestSummary,
      `Reply: ${id} 9-11 AM (use the actual window). Reply ${id} unavailable if needed.`,
    ].filter(Boolean).join("\n");
    await sendText(services.ownerPhone, ownerMessage);
    await sendText(customerPhone, `Miami Knife Guy received your ${record.dayPart} service preference for ${record.requestedDay}. Sean is checking availability. Reply STOP to opt out.`);

    return Response.json({ connected: true, id, message: "Request sent to Sean. You'll receive his proposed service window by text." });
  } catch (error) {
    console.error("Schedule request error", error);
    return Response.json({ error: "The scheduling text could not be sent. Please text Sean directly." }, { status: 502 });
  }
};
