import type { APIRoute } from "astro";
import { pickupReturnBase } from "../../lib/mkgPricing";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const { address, visits = 2 } = await request.json() as { address?: string; visits?: number };
    if (![1, 2].includes(visits)) return Response.json({ error: "Choose pickup, delivery, or both." }, { status: 400 });
    if (typeof address !== "string" || !address || address.trim().length < 8 || address.length > 240) {
      return Response.json({ error: "Enter a complete service address." }, { status: 400 });
    }
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    const origin = process.env.MKG_ROUTE_ORIGIN;
    if (!apiKey || !origin) {
      return Response.json({ unavailable: true, message: "Travel will be calculated and confirmed by Sean." }, { status: 503 });
    }

    const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "routes.distanceMeters",
      },
      body: JSON.stringify({
        origin: { address: origin },
        destination: { address: address.trim() },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_UNAWARE",
      }),
    });
    if (!response.ok) throw new Error(`Routes API returned ${response.status}`);
    const data = await response.json() as { routes?: Array<{ distanceMeters?: number }> };
    const oneWayMeters = data.routes?.[0]?.distanceMeters;
    if (!oneWayMeters) return Response.json({ error: "That route could not be calculated. Check the address." }, { status: 422 });

    const oneWayMiles = oneWayMeters / 1609.344;
    const travelEstimate = pickupReturnBase(oneWayMiles, visits);
    return Response.json({
      oneWayMiles: Math.round(oneWayMiles * 10) / 10,
      travelEstimate,
      visits,
      perVisit: pickupReturnBase(oneWayMiles, 1),
      display: `$${travelEstimate}`,
      note: "$1 per driving mile, $15 minimum per visit. Pickup and delivery are charged separately; fractional miles round up. Sean confirms the route.",
    });
  } catch (error) {
    console.error("Travel quote error", error);
    return Response.json({ error: "Travel could not be calculated right now. Sean will confirm it with the service window." }, { status: 502 });
  }
};
