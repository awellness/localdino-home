'use strict';
const {HubError,makeHub,UUID}=require('./hub-domain');
const WRITE=new Set(['PATCH','PUT']);
function makeHandler({kind,readSession,repository,origin='https://localdino.com',logoChangesEnabled=true}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Vary','Cookie');
  res.setHeader('X-Content-Type-Options','nosniff');
  try{
   const methods=kind==='list'?['GET']:['GET','PATCH','PUT'];
   if(!methods.includes(req.method)){res.setHeader('Allow',methods.join(', '));throw new HubError(405,'Method not allowed.');}
   let session;try{session=readSession(req);}catch{}
   if(!session||typeof session.sub!=='string'||!UUID.test(session.sub))throw new HubError(401,'Sign in to Local Dino.');
   if(!repository)throw new HubError(503,'Shared business setup is not connected yet.');
   const hub=makeHub(repository);
   if(kind==='list')return res.status(200).json({businesses:await hub.list(session.sub)});
   const businessId=req.query?.businessId;
   if(typeof businessId!=='string')throw new HubError(400,'Select a business.');
   if(req.method==='GET')return res.status(200).json(await hub.get(session.sub,businessId));
   if(WRITE.has(req.method)){
    if(req.headers?.origin!==origin||req.headers?.['sec-fetch-site']==='cross-site')throw new HubError(403,'Cross-site writes are not allowed.');
    if(!/^application\/json(?:;|$)/i.test(req.headers?.['content-type']||''))throw new HubError(415,'JSON request required.');
    let raw;try{raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);}catch{throw new HubError(400,'Invalid request.');}
    if(typeof raw!=='string'||Buffer.byteLength(raw)>131072)throw new HubError(413,'Request is too large.');
    let b;try{b=JSON.parse(raw);}catch{throw new HubError(400,'Invalid JSON.');}
    if(!b||Array.isArray(b)||typeof b!=='object'||Object.keys(b).some(k=>!['revision','patch'].includes(k)))throw new HubError(400,'Invalid request fields.');
    if(!logoChangesEnabled&&b.patch&&Object.hasOwn(b.patch,'logoAssetId'))throw new HubError(400,'Existing logos are preserved; shared logo replacement is not enabled yet.');
    return res.status(200).json(await hub.save(session.sub,businessId,b.revision,b.patch));
   }
  }catch(e){
   const status=e instanceof HubError?e.status:500;
   return res.status(status).json({error:e instanceof HubError?e.message:'Shared business request failed.'});
  }
 };
}
module.exports={makeHandler};
