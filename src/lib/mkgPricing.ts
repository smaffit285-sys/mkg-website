export type QuoteItem = {
  description?: string;
  edgeType: "fine" | "serrated" | "thin_single_bevel" | "thick_single_bevel" | "thin_asymmetric" | "thick_asymmetric" | "specialty";
  bladeLengthInches?: number;
  quantity: number;
  repair?: "none" | "minor" | "moderate" | "major" | "heavy" | "severe" | "unknown";
};

const money = (value: number) => `$${value.toFixed(value % 1 === 0 ? 0 : 2)}`;

export function calculateSharpeningEstimate(items: QuoteItem[]) {
  const lines: Array<{ label: string; quantity: number; unitPrice?: number; subtotal?: number; note?: string }> = [];
  let knownTotal = 0;
  let needsReview = false;

  for (const item of items) {
    const quantity = Math.max(1, Math.floor(item.quantity || 1));
    const length = item.bladeLengthInches != null && Number.isFinite(item.bladeLengthInches) && item.bladeLengthInches > 0 ? item.bladeLengthInches : undefined;
    let unitPrice: number | undefined;
    let note: string | undefined;

    if (item.edgeType === "fine") {
      if (length == null) note = "Blade length needed for an exact published-rate estimate.";
      else unitPrice = length <= 6 ? 9 : length * 1.5;
    } else if (item.edgeType === "serrated") {
      if (length == null) note = "Blade length needed for an exact published-rate estimate.";
      else unitPrice = length <= 6 ? 12 : length * 2;
    } else if (item.edgeType === "thin_single_bevel") {
      if (length == null) note = "Blade length needed for an exact published-rate estimate.";
      else unitPrice = length * 3;
    } else if (item.edgeType === "thick_single_bevel") {
      if (length == null) note = "Blade length needed for an exact published-rate estimate.";
      else unitPrice = length * 5;
    } else if (item.edgeType === "thin_asymmetric" || item.edgeType === "thick_asymmetric") {
      if (length == null) note = "Blade length needed for an exact published-rate estimate.";
      else unitPrice = length * (item.edgeType === "thin_asymmetric" ? 3 : 4);
    } else {
      note = "Specialty work requires photo or in-person review.";
    }

    if (unitPrice == null) needsReview = true;
    let repairPrice = 0;
    const specialtyGeometry = ["thin_single_bevel", "thick_single_bevel", "thin_asymmetric", "thick_asymmetric"].includes(item.edgeType);
    if (item.repair === "minor") repairPrice = specialtyGeometry ? 8 : 6;
    if (item.repair === "major") repairPrice = specialtyGeometry ? 30 : 8;
    if (item.repair === "moderate" && specialtyGeometry) repairPrice = 16;
    if (item.repair === undefined || item.repair === "unknown" || item.repair === "heavy" || item.repair === "severe" || (item.repair === "moderate" && !specialtyGeometry) || (item.edgeType === "specialty" && item.repair && item.repair !== "none")) {
      needsReview = true;
      repairPrice = 0;
      note = [note, "Repair price requires assessment; not included in the known subtotal."].filter(Boolean).join(" ");
    }

    const subtotal = unitPrice == null ? undefined : (unitPrice + repairPrice) * quantity;
    if (subtotal != null) knownTotal += subtotal;
    lines.push({
      label: item.description || item.edgeType.replaceAll("_", " "),
      quantity,
      unitPrice: unitPrice == null ? undefined : unitPrice + repairPrice,
      subtotal,
      note,
    });
  }

  return {
    lines: lines.map((line) => ({
      ...line,
      unitPriceDisplay: line.unitPrice == null ? undefined : money(line.unitPrice),
      subtotalDisplay: line.subtotal == null ? undefined : money(line.subtotal),
    })),
    knownTotal,
    knownTotalDisplay: money(knownTotal),
    needsReview,
    disclaimer: "Estimate only. Sean confirms condition, scope, travel, and the final price before work begins.",
  };
}

export const sharpeningAssessment = "Sean assesses every blade before sharpening. If a chip, broken tip, uneven wear, or incorrect geometry affects how it cuts, he explains the corrective work and confirms any additional cost first. If the necessary correction can’t go ahead, he’ll explain why and decline to sharpen the knife.";

export const thinningRates = [20, 40, 60, 100] as const;

export const publishedPricing = {
  fineEdge: "$9 minimum for knives 6 inches or smaller; $1.50 per inch above 6 inches",
  serrated: "$12 minimum for knives 6 inches or smaller; $2 per inch above 6 inches",
  repairs: "Standard knives: minor $6; major $8. Other damage assessed by quote.",
  thinSingleBevel: "$3 per inch",
  thickSingleBevel: "$5 per inch",
  thinAsymmetric: "$3 per inch",
  thickAsymmetric: "$4 per inch",
  specialtyRepairs: "Minor $8; moderate $16; major $30; severe by quote",
  rustRemoval: "$20 per blade",
  thinning: thinningRates.map((price, index) => `Level ${index + 1} $${price}`).join("; ") + "; level confirmed after assessment",
  whetstoneFinish: "From $30 total per knife, including sharpening",
  detailCare: "+$10 per knife in addition to sharpening or restoration",
  travel: "$1 per driving mile from the workshop, with a $15 minimum per pickup or delivery. Choose either or both. Sean confirms the final charge.",
  restaurantReset: "Discuss your kitchen’s needs with Sean",
  restaurantRecurring: "Preferred volume pricing; $80 minimum service visit; repairs, modifications and equipment separate; recurring service agreement required: every two weeks, monthly, or every two months",
  professionalDiscount: "20% off eligible personal knife care with proof of culinary affiliation",
  referralDiscount: "Additional 20% bring-a-friend discount, open to everyone; may be combined with the professional discount; Sean confirms final eligibility and total",
  club: "Essential Edge $39/month; Chef's Drawer $99/month; Private Kitchen Concierge from $199/month",
} as const;

// Internal visit-rate calculation. Do not expose the intermediate tier as an advertised offer.
export function commercialVisitBase(count: number) {
  if (!Number.isInteger(count) || count < 1) throw new RangeError("Positive whole knife count required");
  return count <= 10 ? 80 : count <= 20 ? 80 + (count - 10) * 2 : count * 5;
}

// Independent pickup and delivery visits; distance is one-way from the workshop.
export function pickupReturnBase(oneWayMiles: number, visits: number = 2) {
  if (!Number.isFinite(oneWayMiles) || oneWayMiles < 0) throw new RangeError("Valid distance required");
  if (![0, 1, 2].includes(visits)) throw new RangeError("Choose zero, one or two visits");
  return Math.max(15, Math.ceil(oneWayMiles)) * visits;
}
