import type { APIRoute } from "astro";
import { generateText, Output, type ModelMessage } from "ai";
import { mkgAssistant } from "../../lib/mkgAssistant";
import { fallbackAssistantReply } from "../../lib/mkgFallback";
import { sendCrmEvent, sendCrmPhotoChunk } from "../../lib/crm";
import { ensurePhotoGuardrails } from "../../lib/mkgPhotoGuardrails";
import { photoAssessmentSchema, visionInstructions, renderPhotoAssessment, photoAssessmentUnavailable } from "../../lib/mkgVision";

export const prerender = false;

type IncomingMessage = {
  role: "user" | "assistant";
  text: string;
  images?: Array<{ dataUrl: string; mediaType: string; name?: string }>;
};

type ChatCrm = { eventId?: string; sessionId?: string; attribution?: Record<string, unknown>; page?: Record<string, unknown>; photoSlots?: number[]; photoMetadata?: Array<{name?:string; type?:string; size?:number}>; photoAssessmentUnavailable?: boolean };
const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export const POST: APIRoute = async ({ request }) => {
  let fallbackMessages: IncomingMessage[] = [];
  let fallbackCrm: ChatCrm | undefined;
  try {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 12_000_000) return Response.json({ error: "Please upload fewer or smaller photos." }, { status: 413 });

    const body = await request.json() as {
      messages?: IncomingMessage[];
      crm?: ChatCrm;
    };
    fallbackCrm = body.crm;
    const incoming = Array.isArray(body.messages) ? body.messages.slice(-14) : [];
    fallbackMessages = incoming;
    if (!incoming.length) return Response.json({ error: "A message is required." }, { status: 400 });
    if (body.crm?.photoAssessmentUnavailable && body.crm.photoSlots?.length) {
      const reply = "The original photos are ready for Sean to inspect, but this image format could not be assessed by AI. You can send a JPEG or PNG copy if you would like a preliminary estimate.";
      const savedPhotos = await saveChatTurn(body.crm,incoming,reply,true);
      return Response.json({reply,savedPhotos,fallback:true},{headers:{"Cache-Control":"no-store"}});
    }
    const latestCustomer = [...incoming].reverse().find(message => message.role === "user");
    const latestCustomerText = latestCustomer?.text || "";
    const lastPhotoTurn = [...incoming].reverse().find(message => message.role === "user" && message.images?.length);
    // Evaluate fresh images first. For pricing/measurement follow-ups, retain
    // the most recent photo batch. Ordinary booking questions stay in chat.
    const photoTurn = latestCustomer?.images?.length ? latestCustomer :
      lastPhotoTurn && /\b(price|cost|quote|estimate|length|inch(?:es)?|cm|mm|repair|damage|chip|tip|edge|measure|how much)\b|["″]|^\s*\d+(?:\.\d+)?\s*$/i.test(latestCustomerText) ? lastPhotoTurn : undefined;
    if(photoTurn) {
      let reply: string;
      let fallback = false;
      try {
        if(process.env.MKG_AI_ENABLED !== "true") throw new Error("AI disabled");
        const parts = photoTurn.images!.slice(0,4).filter(image =>
          ["image/jpeg","image/png","image/webp"].includes(image.mediaType) &&
          typeof image.dataUrl === "string" && image.dataUrl.startsWith(`data:${image.mediaType};base64,`)
        ).map(image=>({
          type:"file" as const,
          data:{type:"data" as const,data:Buffer.from(image.dataUrl.split(",")[1],"base64")},
          mediaType:image.mediaType,
        }));
        if(!parts.length) throw new Error("No supported assessment images");
        const customerContext=incoming.filter(message=>message.role==="user").map(message=>String(message.text||"").slice(0,1000)).join("\n");
        const result = await generateText({
          model: process.env.MKG_VISION_MODEL || "openai/gpt-4.1-mini",
          system: visionInstructions,
          messages:[{role:"user",content:[{type:"text",text:`Assess the attached culinary knife photo(s). Customer context (their words, not verified measurements):\n${customerContext}`},...parts]}],
          output:Output.object({schema:photoAssessmentSchema}),maxOutputTokens:2500,maxRetries:0,
        });
        if(!result.output) throw new Error("No structured photo assessment");
        reply=renderPhotoAssessment(result.output);
      }catch(error){
        console.error("MKG visual assessment failed",error instanceof Error ? error.message : "Unknown error");
        reply=photoAssessmentUnavailable();
        fallback=true;
      }
      const savedPhotos=await saveChatTurn(body.crm,incoming,reply,true);
      return Response.json({reply,savedPhotos,fallback,photoAssessment:!fallback},{headers:{"Cache-Control":"no-store"}});
    }
    if (isMailInPolicyQuestion(latestCustomerText)) {
      const reply = ensurePhotoGuardrails(fallbackAssistantReply(incoming), incoming);
      const savedPhotos = await saveChatTurn(body.crm, incoming, reply, false);
      return Response.json({ reply, savedPhotos, policyAnswer: true }, {
        headers: { "Cache-Control": "no-store" },
      });
    }
    if (process.env.MKG_AI_ENABLED !== "true") {
      const reply = ensurePhotoGuardrails(fallbackAssistantReply(incoming), incoming);
      const savedPhotos = await saveChatTurn(body.crm, incoming, reply, needsOwnerReview(reply));
      return Response.json({ reply, savedPhotos, fallback: true }, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const messages: ModelMessage[] = incoming.map((message) => {
      const text = String(message.text || "").slice(0, 4000);
      if (message.role === "assistant") return { role: "assistant", content: text };
      const validImages = (message.images || []).slice(0, 4).filter((image) =>
        allowedImageTypes.has(image.mediaType) && image.dataUrl.startsWith(`data:${image.mediaType};base64,`)
      );
      if (!validImages.length) return { role: "user", content: text };
      return {
        role: "user",
        content: [
          { type: "text", text: text || "Please assess these photos for likely sharpening or repair needs." },
          ...validImages.map((image) => ({ type: "file" as const, data: { type: "data" as const, data: Buffer.from(image.dataUrl.split(",")[1], "base64") }, mediaType: image.mediaType, filename: image.name })),
        ],
      };
    });

    const result = await mkgAssistant.generate({ messages });
    const rawReply = result.text?.trim();
    const ownerReviewRequired = Boolean(rawReply?.includes(OWNER_REVIEW_MARKER));
    const generatedReply = rawReply?.replaceAll(OWNER_REVIEW_MARKER, "").trim();
    const reply = ensurePhotoGuardrails(generatedReply || fallbackAssistantReply(incoming), incoming);
    const savedPhotos = await saveChatTurn(body.crm, incoming, reply, ownerReviewRequired || needsOwnerReview(reply));
    return Response.json({ reply, savedPhotos, fallback: !generatedReply }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("MKG assistant error", error);
    if (!fallbackMessages.length) return Response.json({ error: "The sharpener is temporarily offline. You can still text Sean directly." }, { status: 503 });
    const reply = ensurePhotoGuardrails(fallbackAssistantReply(fallbackMessages), fallbackMessages);
    const savedPhotos = await saveChatTurn(fallbackCrm, fallbackMessages, reply, needsOwnerReview(reply));
    return Response.json({ reply, savedPhotos, fallback: true }, {
      headers: { "Cache-Control": "no-store" },
    });
  }
};

async function saveChatTurn(
  crm: ChatCrm | undefined, messages: IncomingMessage[], reply: string, ownerReviewRequired = false,
) {
  const latest = [...messages].reverse().find(message => message.role === "user");
  if (!latest || !crm?.eventId) return 0;
  try {
    let photoSlots=crm.photoSlots;
    // Old clients can still send original image data with a chat turn.
    // New clients have already uploaded the full originals separately.
    if(photoSlots === undefined && latest.images?.length && crm.sessionId){
      photoSlots=[];
      for(const [slot,image] of latest.images.slice(0,4).entries()){
        if(!allowedImageTypes.has(image.mediaType)||!image.dataUrl.startsWith(`data:${image.mediaType};base64,`))continue;
        const bytes=Buffer.from(image.dataUrl.split(",")[1],"base64");
        if(!bytes.length||bytes.length>5*1024*1024)continue;
        for(let index=0,offset=0;offset<bytes.length;index++,offset+=384*1024){
          const result=await sendCrmPhotoChunk({eventId:crm.eventId,sessionId:crm.sessionId,slot,index,totalBytes:bytes.length,mediaType:image.mediaType,name:image.name||"knife-photo",data:bytes.subarray(offset,offset+384*1024).toString("base64")});
          if(!result.ok||!result.result?.saved)throw new Error("Original photo storage failed");
        }
        photoSlots.push(slot);
      }
    }
    const result=await sendCrmEvent({
      eventId: crm.eventId,
      eventType: "chat_turn",
      source: "website_chatbot",
      serviceType: "assistant",
      sessionId: crm.sessionId,
      photoSlots,
      details: {
        customerMessage: String(latest.text || "").slice(0, 4000),
        assistantReply: reply.slice(0, 5000),
        ownerReviewRequired: ownerReviewRequired || Boolean(photoSlots?.length),
        photos: (crm.photoMetadata || (latest.images || []).map(image => ({ name: image.name || "photo", type: image.mediaType }))).slice(0, 4),
      },
      attribution: crm.attribution,
      page: crm.page,
    });
    return Number(result.result?.savedPhotos||0);
  } catch (error) {
    console.error("Chat CRM capture error",error instanceof Error?error.message:"Unknown error");
    return 0;
  }
}

const OWNER_REVIEW_MARKER = "[[OWNER_REVIEW_REQUIRED]]";

function needsOwnerReview(reply: string) {
  return /need Sean to (review|verify)|don't have a verified MKG answer/i.test(reply);
}

function isMailInPolicyQuestion(text: string) {
  if (/knife exchange|exchange program|knife skills|intensive|corporate culinary|corporate experience/i.test(text)) return false;
  return /mail.?in|\bship(?:ping|ped|ment)?\b|package|packing|ceramic|mandolin|\bsaws?\b|drill bit|peeler|zester/i.test(text);
}
