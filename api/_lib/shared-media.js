'use strict';
const {HubError, access, EDIT_ROLES, UUID} = require('./hub-domain');
const PLAN = Object.freeze({
 review_basic:{review:true,social:false},
 review_advanced:{review:true,social:false},
 review_pro:{review:true,social:false},
 social:{review:false,social:true},
 complete:{review:true,social:true},
 none:{review:false,social:false}
});
const BASIC = new Set(['list','preview','select']);
const ADVANCED = new Set(['crop','resize','edit_image','edit_video','edit_audio','record_voice','upload_broll','tag','upload']);
const PHOTO = new Set(['image/jpeg','image/png','image/webp']);
const SOURCE = new Set(['real','stock','ai','unknown']);
const PRESETS = Object.freeze({
 square:{width:1080,height:1080}, portrait:{width:1080,height:1350},
 vertical:{width:1080,height:1920}, landscape:{width:1200,height:630}
});
const PLATFORM = Object.freeze({
 facebook:['square','landscape','vertical'],
 instagram:['square','portrait','vertical'],
 tiktok:['vertical'], google:['square','landscape']
});
function deny(status,message){throw new HubError(status,message);}
function identifier(v){if(typeof v!=='string'||!UUID.test(v))deny(400,'Invalid identifier.');return v;}
function permissions(grant,entitlement){
 if(!grant||!entitlement||entitlement.verified!==true||entitlement.accountId!==grant.accountId||!Object.hasOwn(PLAN,entitlement.plan))return {library:false,review:false,social:false,edit:false};
 const base=PLAN[entitlement.plan], m=entitlement.modules;
 const review=entitlement.plan!=='none'&&(typeof m?.review==='boolean'?m.review:base.review);
 const social=entitlement.plan!=='none'&&(typeof m?.social==='boolean'?m.social:base.social);
 return {library:review||social,review,social,edit:social&&EDIT_ROLES.has(grant.role)};
}
// Only server-resolved grants and account-bound verified entitlements enter here.
// A plan does not confer membership or administrator rights.
function authorize(context,businessId,operation,product='shared'){
 const grant=access(context?.grant,identifier(businessId));
 const p=permissions(grant,context.entitlement);
 if(!p.library)deny(403,'An eligible subscription is required.');
 if(!['review','social','shared'].includes(product))deny(400,'Invalid product.');
 if(product==='review'&&!p.review||product==='social'&&!p.social)deny(403,'This product requires an upgrade.');
 if(!BASIC.has(operation)&&!ADVANCED.has(operation))deny(400,'Unsupported media operation.');
 if(ADVANCED.has(operation)&&(!p.edit||product==='review'))deny(403,'Advanced media editing requires Social Dino and an editing role.');
 return {grant,permissions:p,photoOnly:product==='review'||!p.social};
}
function available(row,grant,photoOnly){
 if(!row||row.accountId!==grant.accountId||row.businessId!==grant.businessId||!UUID.test(row.id||'')||row.status!=='active')return false;
 // Source adapter must independently verify actual access and permission to reuse.
 // Unreviewed or unknown rights stay out of the publishing picker.
 if(photoOnly&&(!PHOTO.has(row.mimeType)||row.reuseAllowed!==true))return false;
 return true;
}
function safeAsset(row){
 return {id:row.id,title:typeof row.title==='string'?row.title.slice(0,240):'Media',
 mimeType:String(row.mimeType||''),width:Number.isInteger(row.width)&&row.width>0?row.width:null,
 height:Number.isInteger(row.height)&&row.height>0?row.height:null,
 provenance:SOURCE.has(row.provenance)?row.provenance:'unknown',
 serviceTags:Array.isArray(row.serviceTags)?row.serviceTags.filter(x=>typeof x==='string').slice(0,100):[],
 reuseAllowed:row.reuseAllowed===true};
}
function planVariant(platform,preset){
 if(!Object.hasOwn(PLATFORM,platform)||!PLATFORM[platform].includes(preset))deny(400,'Unsupported platform format.');
 return {...PRESETS[preset],platform,preset,preserveOriginal:true,mode:'crop_or_fit'};
}
function makeMedia(repository){
 async function scope(userId,businessId,operation,product){
  identifier(userId);identifier(businessId);
  return authorize(await repository.resolveAuthorized({userId,businessId}),businessId,operation,product);
 }
 return {
  async list({userId,businessId,product='shared'}){
   const s=await scope(userId,businessId,'list',product);
   const rows=await repository.listScoped({userId,businessId,accountId:s.grant.accountId,photoOnly:s.photoOnly,product,operation:'list'});
   if(!Array.isArray(rows))deny(503,'Media library unavailable.');
   const seen=new Set(),assets=[];
   for(const row of rows){if(available(row,s.grant,s.photoOnly)&&!seen.has(row.id)){seen.add(row.id);assets.push(safeAsset(row));}}
   return {permissions:s.permissions,assets};
  },
  async select({userId,businessId,assetId,product='review'}){
   identifier(assetId);
   const s=await scope(userId,businessId,'select',product);
   const row=await repository.getScoped({userId,businessId,accountId:s.grant.accountId,assetId,product,operation:'select'});
   if(row?.id!==assetId||!available(row,s.grant,s.photoOnly)||row.reuseAllowed!==true)deny(404,'Media not available.');
   return safeAsset(row);
  },
  async variant({userId,businessId,assetId,platform,preset,product='social'}){
   identifier(assetId);
   const s=await scope(userId,businessId,'crop',product);
   const row=await repository.getScoped({userId,businessId,accountId:s.grant.accountId,assetId,product,operation:'crop'});
   if(row?.id!==assetId||!available(row,s.grant,false)||!PHOTO.has(row.mimeType)||row.reuseAllowed!==true)deny(404,'Image not available.');
   // Plan only; renderer must reauthorize before storing a derivative or spending credits.
   return {assetId,...planVariant(platform,preset)};
  }
 };
}
module.exports={permissions,authorize,makeMedia,planVariant};
