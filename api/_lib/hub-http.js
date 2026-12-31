'use strict';
const {HubError,makeHub,UUID}=require('./hub-domain');
const {friendlyFor,codeFromError,normalizeSetup}=require('./hub-setup');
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
   if(!session||typeof session.sub!=='string'||!UUID.test(session.sub))throw new HubError(401,friendlyFor('not_signed_in'),'not_signed_in');
   if(!repository)throw new HubError(503,friendlyFor('hub_unavailable'),'hub_unavailable');
   const hub=makeHub(repository);
   if(kind==='list'){
    const businesses=await hub.list(session.sub);
    let setup=null;
    if(typeof repository.setupState==='function'){
     try{setup=normalizeSetup(await hub.setup(session.sub));}
     catch(e){if(e instanceof HubError&&e.status===503)throw new HubError(503,friendlyFor('hub_unavailable'),'hub_unavailable');throw e;}
    }else if(!businesses.length)setup=normalizeSetup({state:'business_not_created'});
    else{
     const pending=businesses.find(b=>!b.profileReady);
     setup=normalizeSetup(pending?{state:pending.isOwner?'profile_missing':'owner_approval_required',businessId:pending.businessId,businessName:pending.name,accountId:pending.accountId,role:pending.role}:{state:'complete',businessId:businesses[0].businessId,businessName:businesses[0].name,accountId:businesses[0].accountId,role:businesses[0].role});
    }
    return res.status(200).json({businesses,setup});
   }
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
   const code=e instanceof HubError?(e.code||codeFromError(e)||(status===401?'not_signed_in':status===503?'hub_unavailable':null)): 'hub_unavailable';
   const message=code?friendlyFor(code):(e instanceof HubError?e.message:'Shared business request failed.');
   return res.status(status).json({error:message,...(code?{code,state:code}:{})});
  }
 };
}
module.exports={makeHandler};
