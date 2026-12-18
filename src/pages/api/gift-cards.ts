import type { APIRoute } from "astro";
import { giftEngine } from "../../lib/gift-cards";
export const prerender = false;
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex"}});
export const POST: APIRoute=async ({request,url})=>{
  try {
    const origin=request.headers.get("origin");
    if(origin && origin!==url.origin && origin!=="https://www.miamiknifeguy.com" && origin!=="https://miamiknifeguy.com")return reply({error:"Invalid request origin."},403);
    if(Number(request.headers.get("content-length")||0)>20000)return reply({error:"Request too large."},413);
    const text=await request.text();
    if(text.length>20000)return reply({error:"Request too large."},413);
    const body=JSON.parse(text);
    if(!body || !["config","checkout","status","lookup"].includes(body.action))return reply({error:"Invalid request."},400);
    const result=await giftEngine(body);
    return reply(result.data,result.status);
  }catch {return reply({error:"Gift card service is temporarily unavailable. Please try again or contact MKG."},503);}
};
