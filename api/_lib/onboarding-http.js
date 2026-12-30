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
   if(typeof raw!=='string'||Buffer.byteLength(raw)>3000000)throw new HubError(413,'Profile too large.');
   let body;try{body=JSON.parse(raw);}catch{throw new HubError(400,'Invalid profile.');}
   if(!body||Array.isArray(body))throw new HubError(400,'Invalid setup fields.');
   if(body.action==='suggest'){
    if(Object.keys(body).some(k=>!['action','details','services'].includes(k))||!body.details||Array.isArray(body.details)||Object.keys(body.details).length!==4||!['name','industry','location','description'].every(k=>typeof body.details[k]==='string'&&body.details[k].length<=2000)||!body.details.name.trim()||!body.details.industry.trim()||!Array.isArray(body.services)||body.services.length>10||body.services.some(v=>typeof v!=='string'||!v.trim()||v.length>200))throw new HubError(400,'Invalid suggestion request.');
    return res.status(200).json(await repository.suggestServices(session.sub,body.details,body.services));
   }
   if(Object.keys(body).some(k=>!['profile','logo'].includes(k))||!Object.hasOwn(body,'profile')||Buffer.byteLength(JSON.stringify(body.profile))>120000)throw new HubError(400,'Invalid setup fields.');
   const profile=validateProfile(body.profile);
   if(Object.hasOwn(body,'logo')){
    const logo=body.logo;
    if(!logo||Object.keys(logo).length!==2||logo.mime!=='image/png'||typeof logo.data!=='string'||logo.data.length>2796204||!/^[A-Za-z0-9+/]+={0,2}$/.test(logo.data))throw new HubError(400,'Invalid logo. Choose a PNG, JPG or WebP under 2 MB.');
    return res.status(200).json(await repository.createFirstBusinessLogo(session.sub,profile,logo));
   }
   return res.status(200).json(await repository.createFirstBusiness(session.sub,profile));
  }catch(e){return res.status(e instanceof HubError?e.status:500).json({error:e instanceof HubError?e.message:'Business setup failed. Please retry.'});}
 };
}
module.exports={makeOnboarding,validateProfile};
