'use strict';
const {HubError,UUID,parsePatch}=require('./hub-domain');
function validateProfile(p){
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.hasOwn(p,'logoAssetId'))throw new HubError(400,'Invalid business profile.');
 const v=parsePatch(p);
 if(!v.name||!v.industry||!Array.isArray(v.services)||!v.services.length)throw new HubError(400,'Business name, industry and at least one service are required.');
 if(new Set(v.services.map(s=>s.name.toLowerCase())).size!==v.services.length)throw new HubError(400,'Service names must be distinct.');
 return v;
}
function makeOnboarding({readSession,repository,origin='https://localdino.com'}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Cookie');
  try{
   if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');throw new HubError(405,'Method not allowed.');}
   let session;try{session=readSession(req);}catch{}
   if(!session||!UUID.test(session.sub||''))throw new HubError(401,'Sign in to Local Dino.');
   if(!repository)throw new HubError(503,'Business setup is temporarily unavailable.');
   if(req.method==='GET')return res.status(200).json(await repository.onboardingState(session.sub));
   if(req.headers?.origin!==origin||req.headers?.['sec-fetch-site']==='cross-site')throw new HubError(403,'Cross-site writes are not allowed.');
   if(!/^application\/json(?:;|$)/i.test(req.headers?.['content-type']||''))throw new HubError(415,'JSON required.');
   let raw;try{raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);}catch{throw new HubError(400,'Invalid setup.');}
   if(typeof raw!=='string'||Buffer.byteLength(raw)>120000)throw new HubError(413,'Profile too large.');
   let body;try{body=JSON.parse(raw);}catch{throw new HubError(400,'Invalid profile.');}
   if(!body||Array.isArray(body)||Object.keys(body).length!==1||!Object.hasOwn(body,'profile'))throw new HubError(400,'Invalid setup fields.');
   const profile=validateProfile(body.profile);
   return res.status(200).json(await repository.createFirstBusiness(session.sub,profile));
  }catch(e){return res.status(e instanceof HubError?e.status:500).json({error:e instanceof HubError?e.message:'Business setup failed. Please retry.'});}
 };
}
module.exports={makeOnboarding,validateProfile};
