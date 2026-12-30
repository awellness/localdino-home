'use strict';
const {readSession}=require('./_lib/common');
const {createHmac,randomUUID}=require('node:crypto');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed.'});
 try{
  const s=readSession(req),secret=process.env.LOCALDINO_HANDOFF_SECRET;
  if(!s)return res.status(401).json({error:'Sign in required.'});
  const userId=s.sub;
  const businessId=req.query?.businessId;
  if(typeof userId!=='string'||!UUID.test(userId)||typeof businessId!=='string'||!UUID.test(businessId))return res.status(400).json({error:'Invalid business or login.'});
  if(!secret||secret.length<32)return res.status(503).json({error:'Media unavailable.'});
  const iat=Math.floor(Date.now()/1000),body=JSON.stringify({v:1,iat,exp:iat+30,jti:randomUUID(),userId,businessId});
  const sig=createHmac('sha256',secret).update('localdino:catalog:v1:'+body).digest('hex');
  const r=await fetch('https://eejhvgjkvtfoudyzdgzd.supabase.co/functions/v1/localdino-media-catalog',{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json','x-localdino-media-signature':sig},body,signal:AbortSignal.timeout(55000)});
  const result=await r.json();
  return res.status(r.ok?200:[401,403,404].includes(r.status)?r.status:503).json(r.ok?result:{error:typeof result.error==='string'?result.error:'Media unavailable.'});
 }catch{return res.status(503).json({error:'Media library temporarily unavailable.'});}
};
