import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateSharpeningEstimate, commercialVisitBase, pickupReturnBase } from "../src/lib/mkgPricing.ts";
import { fallbackAssistantReply } from "../src/lib/mkgFallback.ts";
import { ensurePhotoGuardrails, PHOTO_REVIEW_DISCLAIMER } from "../src/lib/mkgPhotoGuardrails.ts";

test("published knife rates are calculated deterministically", () => {
  const quote = calculateSharpeningEstimate([
    { description: "6-inch chef knife", edgeType: "fine", bladeLengthInches: 6, quantity: 1, repair: "none" },
    { description: "8-inch chef knife", edgeType: "fine", bladeLengthInches: 8, quantity: 2, repair: "minor" },
    { description: "7-inch bread knife", edgeType: "serrated", bladeLengthInches: 7, quantity: 1, repair: "major" },
  ]);
  assert.equal(quote.lines[0].subtotal, 9);
  assert.equal(quote.lines[1].subtotal, 36);
  assert.equal(quote.lines[2].subtotal, 22);
  assert.equal(quote.knownTotal, 67);
  assert.equal(quote.needsReview, false);
});

test("unknown specialty and heavy work are marked for review", () => {
  const quote = calculateSharpeningEstimate([
    { description: "Kitchen shears", edgeType: "specialty", quantity: 1, repair: "none" },
    { description: "Damaged cleaver", edgeType: "fine", bladeLengthInches: 8, quantity: 1, repair: "heavy" },
  ]);
  assert.equal(quote.needsReview, true);
  assert.match(quote.lines[0].note, /requires photo or in-person review/i);
  assert.match(quote.lines[1].note, /requires assessment/i);
});

test("rendered pages include the accessible assistant and scheduling controls", async () => {
  const html = await readFile(new URL("../dist/client/index.html", import.meta.url), "utf8");
  assert.match(html, /Feeling a little dull today\?/);
  assert.match(html, /aria-controls="mkg-chat-panel"/);
  assert.match(html, /Request a service window/);
  assert.match(html, /AI can make mistakes/);
  assert.match(html, /Add knife photos for a preliminary AI assessment/);
  assert.match(html, /<script type="module" src="\/_astro\/MKGAssistant\.[^"]+\.js"><\/script>/);
  assert.doesNotMatch(html, /src="\/_astro\/crm-capture\.js"/);
});

test("local fallback answers core pricing and service questions", () => {
  const price = fallbackAssistantReply([{ role: "user", text: "How much will sharpening cost?" }]);
  assert.match(price, /\$9 minimum/);
  assert.match(price, /\$12 minimum/);
  const thinning = fallbackAssistantReply([{ role: "user", text: "Does my wedging knife need thinning?" }]);
  assert.match(thinning, /\$20, \$40, \$60/);
  const photos = fallbackAssistantReply([{ role: "user", text: "Take a look", images: [{}] }]);
  assert.match(photos, /private storage is confirmed/i);
  assert.match(photos, /text the photos/i);
  assert.match(photos, /human review/i);
  assert.match(price, /tap the \+ button/i);
  assert.match(price, /ruler/i);
  assert.match(price, /AI can make mistakes/i);
});

test("assistant instructions define cautious image-based knife assessment", async () => {
  const source = await readFile(new URL("../src/lib/mkgAssistant.ts", import.meta.url), "utf8");
  assert.match(source, /reverse bow\/recurve\/low spot/i);
  assert.match(source, /edge-down, low-angle, backlit board-contact photo/i);
  assert.match(source, /ruler or tape measure beside the blade in the same plane/i);
  assert.match(source, /AI can make mistakes/i);
  assert.match(source, /What Sean must confirm/i);
});

test("photo guardrails deterministically add profile instructions and human-review warning", () => {
  const reply = ensurePhotoGuardrails("Upload a clear side view.", [
    { role: "user", text: "How should I photograph my knives?" },
  ]);
  assert.match(reply, /known-flat cutting board/i);
  assert.match(reply, /board height/i);
  assert.match(reply, /camera level with the edge/i);
  assert.match(reply, /light visible behind any gap/i);
  assert.match(reply, new RegExp(PHOTO_REVIEW_DISCLAIMER.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(ensurePhotoGuardrails("Ordinary answer.", [{ role: "user", text: "What does sharpening cost?" }]), "Ordinary answer.");
});

test("mail-in guidance uses the approved service rules and unknowns defer to Sean", () => {
  const mailIn = fallbackAssistantReply([{ role: "user", text: "Can I ship a ceramic knife or mandolin?" }]);
  assert.match(mailIn, /not ceramic knives/i);
  assert.match(mailIn, /mandolin blades must be removable/i);
  assert.match(mailIn, /three business days/i);
  assert.match(mailIn, /private address/i);

  const unknown = fallbackAssistantReply([{ role: "user", text: "Do you sponsor competitive underwater basket weaving?" }]);
  assert.match(unknown, /need Sean to review/i);
  assert.doesNotMatch(unknown, /yes|promise/i);
});


test("offer questions stay in their own chatbot paths", () => {
  const club = fallbackAssistantReply([{ role: "user", text: "How much is club membership?" }]);
  assert.match(club, /Miami Knife Club options/);
  assert.doesNotMatch(club, /Do not ship yet/);
  const restaurant = fallbackAssistantReply([{ role: "user", text: "What does Sharp After Dark cost?" }]);
  assert.match(restaurant, /\$80 minimum service visit/);
  assert.match(restaurant, /after the last ticket/);
  const exchange = fallbackAssistantReply([{ role: "user", text: "Does the knife exchange include shipping?" }]);
  assert.match(exchange, /\$99 with shipping included/);
  assert.match(exchange, /\/book\/knife-exchange\//);
  const course = fallbackAssistantReply([{ role: "user", text: "Is the online course included in Knife Club?" }]);
  assert.match(course, /planned and is not a current membership benefit/);
});

test("commercial visit base has no pricing cliff",()=>{
  assert.deepEqual([1,5,10,11,15,19,20,21,40].map(commercialVisitBase),[80,80,80,82,90,98,100,105,200]);
  for(let i=1;i<100;i++) assert.ok(commercialVisitBase(i+1)>=commercialVisitBase(i));
});
test("pickup and delivery are independent, $15 minimum per visit",()=>{
  assert.deepEqual([7,10,15,20,22].map(miles=>pickupReturnBase(miles,1)),[15,15,15,20,22]);
  assert.deepEqual([7,10,15,20,22].map(miles=>pickupReturnBase(miles,2)),[30,30,30,40,44]);
  assert.equal(pickupReturnBase(15.1,1),16);
  assert.equal(pickupReturnBase(20,0),0);
});
test("specialty geometry uses separate repair prices",()=>{
  const q=calculateSharpeningEstimate([{edgeType:"thick_asymmetric",bladeLengthInches:8,quantity:1,repair:"moderate"},{edgeType:"thin_single_bevel",bladeLengthInches:6,quantity:1,repair:"major"}]);
  assert.equal(q.knownTotal,96);
});

test("White Glove and professional benefits match current policy",()=>{
 const reply=(text)=>fallbackAssistantReply([{role:"user",text}]);
 assert.match(reply("What is White Glove packaging?"), /\$10 per knife/);
 assert.match(reply("White Glove"), /Travel is separate/);
 assert.match(reply("kosher handling"), /confirms special handling/);
 assert.match(reply("professional discount"), /can be combined/);
 assert.match(reply("restaurant knife service"), /every two weeks, monthly, or every two months/i);
});

test("assistant distinguishes optional finish and care from necessary corrective work", () => {
  const reply = text => fallbackAssistantReply([{ role: "user", text }]);
  assert.match(reply("What does whetstone finish cost?"), /From \$30 total per knife, including sharpening/);
  assert.match(reply("What does Detail Care include?"), /\+\$10 per knife/);
  assert.match(reply("My knife has a broken tip"), /confirms any additional cost first/);
});

test("photo assessment prices visible damage from published rates rather than asking the customer to grade it", async()=>{
  const {renderPhotoAssessment}=await import("../src/lib/mkgVision.ts");
  const item={label:"Santoku",visible:["Several visible chips along the cutting edge"],edgeType:"fine",lengthInches:7,lengthSource:"customer_measurement",repair:"minor",work:"Sharpening plus likely chip repair",limitations:"Chip depth and profile require inspection."};
  const reply=renderPhotoAssessment({items:[item],nextEvidence:"none"});
  assert.match(reply,/Several visible chips/);
  assert.match(reply,/\$16\.50 for sharpening plus likely repair/);
  assert.match(reply,/human review/);
  const noScale=renderPhotoAssessment({items:[{...item,lengthInches:7,lengthSource:"unavailable",repair:"damage_uncertain"}],nextEvidence:"none"});
  assert.match(noScale,/no reliable measurement/);
  assert.match(noScale,/\$6 minor or \$8 major/);
  assert.match(noScale,/blade length, or send a full side photo with a ruler/);
  assert.doesNotMatch(noScale,/\$16\.50/);
  const severe=renderPhotoAssessment({items:[{...item,repair:"refer"}],nextEvidence:"none"});
  assert.match(severe,/confirm the appropriate service and price/);
  assert.doesNotMatch(severe,/\$10\.50/);
});
test("unassessed repair is not silently priced as zero",async()=>{
  const unknown=calculateSharpeningEstimate([{edgeType:"fine",bladeLengthInches:8,quantity:1,repair:"unknown"}]);
  assert.equal(unknown.knownTotal,12);
  assert.equal(unknown.needsReview,true);
  assert.match(unknown.lines[0].note,/not included/);
  const {renderPhotoAssessment,photoAssessmentUnavailable}=await import("../src/lib/mkgVision.ts");
  const reply=renderPhotoAssessment({items:[{label:"Chef knife",visible:["Edge obscured"],edgeType:"fine",lengthInches:8,lengthSource:"ruler",repair:"unknown",work:"Condition needs review",limitations:"Edge hidden"}],nextEvidence:"edge_closeup"});
  assert.match(reply,/\$12 for sharpening only/);
  assert.match(reply,/not assumed to be zero/);
  assert.match(reply,/close-up/);
  assert.match(photoAssessmentUnavailable(),/don't need to decide whether repair is necessary/);
});

test("uncertain standard repair gives conditional combined range rather than a firm quote",async()=>{
  const {renderPhotoAssessment, visionInstructions}=await import("../src/lib/mkgVision.ts");
  const response=renderPhotoAssessment({items:[{label:"Kitchen knife",visible:["Visible nicks"],edgeType:"fine",lengthInches:7,lengthSource:"customer_measurement",repair:"damage_uncertain",work:"Sharpening and likely repair",limitations:"Severity unclear"}],nextEvidence:"edge_closeup"});
  assert.match(response,/\$10\.50 for sharpening only/);
  assert.match(response,/\$16\.50–\$18\.50/);
  assert.match(response,/not a confirmed repair quote/);
  assert.match(visionInstructions,/upside-down/);
});
