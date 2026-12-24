import type { APIRoute } from "astro";
import { sendCrmPhotoChunk } from "../../lib/crm";
export const prerender = false;
const id = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9._:-]{8,160}$/.test(v);
export const POST: APIRoute = async ({ request }) => {
  try {
    const length = Number(request.headers.get("content-length") || 0);
    if(length > 600_000) return Response.json({error:"Photo chunk too large."},{status:413});
    const origin = request.headers.get("origin");
    if(origin && origin !== new URL(request.url).origin && !["https://www.miamiknifeguy.com","https://miamiknifeguy.com"].includes(origin)) return Response.json({error:"Invalid origin."},{status:403});
    const body=await request.json();
    if(!id(body?.eventId)||!id(body?.sessionId)||!Number.isInteger(body.slot)||body.slot<0||body.slot>3||!Number.isInteger(body.index)||body.index<0||body.index>13||!Number.isInteger(body.totalBytes)||body.totalBytes<1||body.totalBytes>5*1024*1024||typeof body.name!=="string"||body.name.length>180||typeof body.mediaType!=="string"||typeof body.data!=="string"||body.data.length>524288)return Response.json({error:"Invalid photo chunk."},{status:400});
    const {eventId,sessionId,slot,index,totalBytes,name,mediaType,data}=body;
    const result=await sendCrmPhotoChunk({eventId,sessionId,slot,index,totalBytes,name,mediaType,data});
    if(!result.ok || !result.result?.saved) return Response.json({error:"Photo storage unavailable."},{status:503});
    return Response.json({saved:true,complete:Boolean(result.result.complete)});
  } catch (error) {
    console.error("CRM photo upload failed",error instanceof Error?error.message:"Unknown error");
    return Response.json({error:"Photo could not be saved. Please retry."},{status:502});
  }
};
