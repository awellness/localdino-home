'use strict';
const {readSession}=require('./_lib/common');
const {createHmac,randomUUID}=require('node:crypto');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'Method not allowed.'});
 try{
  const s=readSession(req),secret=process.env.LOCALDINO_HANDOFF_SECRET;
  if(!s)return res.status(401).json({error:'Sign in required.'});
  const userId=s.sub;
  const incoming=req.method==='POST'?(typeof req.body==='string'?JSON.parse(req.body):req.body):null;
  if(req.method==='POST'&&(req.headers.origin!=='https://localdino.com'||req.headers['sec-fetch-site']==='cross-site'||!incoming||typeof incoming!=='object'||Array.isArray(incoming)||!['label','upload','bytes','upload_ticket','label_batch'].includes(incoming.op)))return res.status(403).json({error:'Invalid media action.'});
  const businessId=incoming?.businessId||req.query?.businessId;
  if(typeof userId!=='string'||!UUID.test(userId)||typeof businessId!=='string'||!UUID.test(businessId))return res.status(400).json({error:'Invalid business or login.'});
  if(!secret||secret.length<32)return res.status(503).json({error:'Media unavailable.'});
  const iat=Math.floor(Date.now()/1000),base={iat,exp:iat+30,jti:randomUUID(),userId,businessId},body=JSON.stringify(!incoming?{v:1,...base}:{v:2,...base,op:incoming.op,...(incoming.op==='label'?{assetId:incoming.assetId,origin:incoming.origin,services:incoming.services}:incoming.op==='upload'?{origin:incoming.origin,service:incoming.service,data:incoming.data,confirm:incoming.confirm}:incoming.op==='upload_ticket'?Object.fromEntries(['fileName','mime','size','sha256','kind','origin','service','confirm','noPeople','ownRecording'].map(k=>[k,incoming[k]])):incoming.op==='label_batch'?{assetIds:incoming.assetIds,origin:incoming.origin}:{assetId:incoming.assetId})});
  if(Buffer.byteLength(body)>3000000)return res.status(413).json({error:'Image too large.'});
  const sig=createHmac('sha256',secret).update('localdino:catalog:v1:'+body).digest('hex');
  const r=await fetch('https://eejhvgjkvtfoudyzdgzd.supabase.co/functions/v1/localdino-media-catalog',{method:'POST',redirect:'error',cache:'no-store',headers:{'content-type':'application/json','x-localdino-media-signature':sig},body,signal:AbortSignal.timeout(55000)});
  const result=await r.json();
  return res.status(r.ok?200:[400,401,403,404,409,413].includes(r.status)?r.status:503).json(r.ok?result:{error:typeof result.error==='string'?result.error:'Media unavailable.'});
 }catch{return res.status(503).json({error:'Media library temporarily unavailable.'});}
};
