import { publishedPricing, sharpeningAssessment } from "./mkgPricing.ts";

type Message = { role: "user" | "assistant"; text: string; images?: unknown[] };

export function fallbackAssistantReply(messages: Message[]) {
  const last = [...messages].reverse().find((message) => message.role === "user");
  const text = (last?.text || "").toLowerCase();
  const hasPhotos = Boolean(last?.images?.length);

  if (hasPhotos) {
    return "The photos reached this chat, but automated visual assessment is unavailable. Sean can inspect the originals when private storage is confirmed. If the upload could not be saved, please text the photos to (305) 909-5773 or use /send-photos/. Include a ruler beside each blade and a close view of damage. Any estimate needs his human review.";
  }
  if (/knife exchange|exchange program/.test(text)) {
    return "The Knife Exchange Program is listed at $99 with shipping included. Trade dull knives for sharp refurbished ones after Sean confirms eligibility and the handoff. Start at /book/knife-exchange/.";
  }
  if (/knife skills|intensive|workshop/.test(text)) {
    return "The Knife Skills Intensive is $399 for four weeks of weekly two-hour sessions with sharpening instruction. Sean confirms the next available schedule at /book/knife-skills/.";
  }
  if (/corporate culinary|team event|corporate experience/.test(text)) {
    return "The Corporate Culinary Experience is a half-day event for up to 15 participants, with a sharpening demonstration and meal. It starts at $1,200; Sean confirms scope and availability at /book/corporate-experience/.";
  }
  if (/online course|knife care course/.test(text)) {
    return "The Miami Knife Club online knife care course is planned and is not a current membership benefit. Ask Sean for care guidance between service visits.";
  }
  if (/mail.?in|\bship(?:ping|ped|ment)?\b|ceramic|mandolin|\bsaws?\b|drill bit|peeler|zester/.test(text)) {
    return "Do not ship yet. Mail-in service starts with an online quote at /book/mail-in/. MKG reviews almost anything with a blade, but not ceramic knives, saws, drill bits, peelers, or zesters; mandolin blades must be removable. Customers pay current inbound and return shipping. Standard turnaround is three business days from arrival to departure, subject to final inspection, quote approval, payment details, and unusual work. The private address is provided only after the quote is complete and you are filling out the shipping intake. For approved shipments, clean and dry every knife, guard every edge and point, immobilize the protected knives in a sturdy box, and use tracking.";
  }
  if (/restaurant|hotel|commercial|fleet|sharp after dark/.test(text)) {
    return `Commercial programs start from $5 per knife, with an $80 minimum service visit and preferred volume pricing. Recurring service agreement required: every two weeks, monthly, or every two months. Repairs, modifications and equipment are separate. For confirmed accounts within agreed areas and schedules, Sharp After Dark collects after the last ticket and returns before prep the next day.`;
  }
  if (/white glove|detail care|whetstone|performance edge|hand.finish|hand polish|handle waxing|handle conditioning|kosher|halal|special handling/.test(text)) {
    return `Whetstone Finish is additional hand-finishing on whetstones. ${publishedPricing.whetstoneFinish}. Detail Care adds deep cleaning, compatible handle conditioning, and protective packaging. ${publishedPricing.detailCare}. Travel is separate. Sean confirms special handling instructions and which knives get each option before work.`;
  }
  if (/affiliate|points|ambassador/.test(text)) {
    return "Ask Sean about professional referral opportunities. A formal rewards program is not yet available.";
  }
  if (/discount|bring.a.friend|referral/.test(text)) {
    return "Culinary professionals receive 20% off eligible personal knife care with proof of affiliation. Bring a friend for an additional 20% discount, open to everyone. These benefits can be combined; Sean confirms the final amount and eligibility.";
  }
  if (/club|membership|concierge/.test(text)) {
    return `Miami Knife Club options are ${publishedPricing.club}. Essential Edge suits smaller active drawers, Chef's Drawer supports a larger rotation, and Private Kitchen Concierge adds higher-touch care and route planning.`;
  }
  if (/pickup|delivery|collect|travel|drop.?off/.test(text)) {
    return `Choose workshop handoff, pickup only, delivery only, or both. ${publishedPricing.travel}. Enter the full address in Service Details; Sean confirms the final amount before scheduling.`;
  }
  if (/price|cost|quote|estimate|how much/.test(text)) {
    return `I can build an estimate from the published rates. Fine-edge knives are ${publishedPricing.fineEdge}. Serrated knives are ${publishedPricing.serrated}. Repairs are ${publishedPricing.repairs}; thinning is ${publishedPricing.thinning}. You can also tap the + button to upload up to four photos for a preliminary AI assessment. Include each full knife beside a ruler in the same plane, close-ups of the edge and tip, and an edge-down view on a known-flat board. AI can make mistakes; all visible findings, dimensions, work, and prices are estimates subject to Sean's human review. How many knives do you have? You can send photos and Sean can assess any damage.`;
  }
  if (/thin|wedge|geometry|behind the edge/.test(text)) {
    return `Sharpening restores the apex; thinning removes material behind the edge when a knife still wedges or feels thick after sharpening. Thinning is priced at $20, $40, $60 or $100 depending on the level of work. Clear side-profile and choil photos help Sean assess it.`;
  }
  if (/chip|broken tip|repair|crack|bend|bent/.test(text)) {
    return `Standard knife repairs are $6 minor and $8 major. Specialty geometry repairs are $8 minor, $16 moderate, $30 major and severe by quote, added to sharpening. ${sharpeningAssessment} A crack, serious bend, or structural damage needs an in-person safety review. Upload a close edge photo and a full side-profile photo with a common object for scale.`;
  }
  if (/serrat|bread knife/.test(text)) {
    return `Serrated sharpening starts at $12 for 6 inches or smaller and is $2 per inch above that. Each scallop is treated deliberately; tell me the blade length or send a photo so the condition can be assessed.`;
  }
  if (/single.?bevel|deba|yanagiba|usuba/.test(text)) {
    return `Thin single-bevel work is $3 per inch; thick single-bevel work is $5 per inch. Thin asymmetric work is $3 per inch and thick asymmetric work is $4 per inch. Specialty repairs are $8 minor, $16 moderate, $30 major and severe by quote. Photos of both faces, the edge, and the tip help determine the correct path.`;
  }
  if (/japanese|german|premium|expensive|custom|steel/.test(text)) {
    return "MKG prices the work by geometry, finish, condition, and intended use. Working Edge is for daily tools. Whetstone Finish adds hand-finishing, and Detail Care adds deep cleaning, compatible handle conditioning, and protective packaging. Tell me what knife it is and how you use it.";
  }
  if (/hone|honing|rod|steel/.test(text)) {
    return "Honing can realign or refresh an edge between sharpenings, but it does not replace sharpening once the apex is rounded or damaged. Use light pressure and a suitable rod; aggressive grooved steels can remove more material and leave a rougher edge.";
  }
  if (/how often|frequency|when.*sharpen|dull/.test(text)) {
    return "Sharpen when performance drops—not by a rigid calendar. Steel, cutting board, technique, and workload all matter. Sliding on tomato skin, crushing herbs, or needing extra force are practical signs. A ceramic rod may extend the interval if the edge is not damaged.";
  }
  if (/board|dishwasher|care|rust|store|storage/.test(text)) {
    return "Use wood or quality plastic boards, hand-wash and dry promptly, and store the edge in a guard, block, or secure magnetic rack. Glass, stone, ceramic boards, dishwasher cycles, and loose drawer storage shorten edge life or damage finishes.";
  }
  if (/choose|best option|which service|recommend/.test(text)) {
    return "For everyday sharpening, start with Working Edge. Ask about Whetstone Finish for additional hand-finishing or add Detail Care to either edge service. Sean assesses every blade and confirms necessary corrections and their cost before sharpening. What are you sharpening and how do you use it?";
  }
  return "I don’t have a verified MKG answer for that yet, so I need Sean to review it rather than guess. The question is saved in the chat record for owner review, but I do not have your contact details here. Please text Sean at (305) 909-5773 or submit a service request if you want a direct reply.";
}
