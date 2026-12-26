import type { APIRoute } from "astro";
import { normalizeMobile, portalConfigured, portalEngine, sameOrigin, SESSION_COOKIE, CHALLENGE_COOKIE, portalCookieOptions, privateHeaders } from "../../lib/customerPortal";

export const prerender = false;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: privateHeaders });
export const POST: APIRoute = async ({ request, cookies }) => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." },403);
  if (!portalConfigured()) return json({error:"Private access is not available yet. You can still book as a guest."},503);
  try {
    if (Number(request.headers.get("content-length")||0)>12000) return json({error:"Request too large."},413);
    const text=await request.text();
    if(text.length>12000)return json({error:"Request too large."},413);
    let body;
    try{body=JSON.parse(text)}catch{return json({error:"Invalid request."},400)}
    if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request."},400);
    const action=body.action;
    if(action==="begin") {
      const phone=normalizeMobile(body.phone);
      if(!phone)return json({error:"Enter a valid US mobile number."},400);
      const referral=typeof body.referral==="string"&&/^[A-Z0-9]{6,24}$/i.test(body.referral)?body.referral.toUpperCase():"";
      const ip=(request.headers.get("x-vercel-forwarded-for")||"unknown").split(",")[0].trim().slice(0,100);
      const result=await portalEngine({action:"begin",phone,ip,referral});
      if(result.status!==200)return json({error:result.data?.error||"Unable to send the code."},result.status);
      if(typeof result.data?.challenge!=="string"||!/^[a-f0-9]{64}$/.test(result.data.challenge))return json({error:"Verification unavailable."},503);
      cookies.set(CHALLENGE_COOKIE,result.data.challenge,{...portalCookieOptions,maxAge:600});
      return json({sent:true});
    }
    if(action==="verify"){
      const code=typeof body.code==="string"?body.code.trim():"";
      if(!/^\d{4,10}$/.test(code))return json({error:"Enter the verification code from your text."},400);
      const result=await portalEngine({action:"verify",challenge:cookies.get(CHALLENGE_COOKIE)?.value||"",code});
      if(result.status!==200)return json({error:result.data?.error||"Verification failed."},result.status);
      const token=result.data?.token;
      if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token))return json({error:"Private access is temporarily unavailable."},503);
      cookies.delete(CHALLENGE_COOKIE,portalCookieOptions);
      cookies.set(SESSION_COOKIE,token,{...portalCookieOptions,maxAge:Math.min(Number(result.data.expiresIn)||2592000,2592000)});
      return json({signedIn:true}); // server token never appears in the browser response body
    }
    const session=cookies.get(SESSION_COOKIE)?.value;
    if(!session)return json({error:"Please sign in."},401);
    // Explicit allowlist: raw session and challenge values come only from cookies.
    let payload:Record<string,unknown>;
    if(action==="session"||action==="dashboard"||action==="logout")payload={action,session};
    else if(action==="register")payload={action,session,firstName:body.firstName,lastName:body.lastName,marketingConsent:body.marketingConsent===true};
    else if(action==="request")payload={action,session,service:body.service,requestId:body.requestId,knifeCount:body.knifeCount,handoff:body.handoff,notes:body.notes};
    else if(action==="knife")payload={action,session,id:body.id,requestId:body.requestId,name:body.name,maker:body.maker,notes:body.notes};
    else return json({error:"Unknown action."},400);
    const result=await portalEngine(payload);
    if(result.status===401||(action==="logout"&&result.status===200))cookies.delete(SESSION_COOKIE,portalCookieOptions);
    return json(result.data,result.status);
  } catch {
    // Do not log phone numbers, codes, session cookies or raw customer records.
    return json({error:"Private access is temporarily unavailable. Please try again or contact MKG."},503);
  }
};
