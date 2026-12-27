'use strict';
const {randomUUID}=require('node:crypto');
const {UUID,parsePatch}=require('./hub-domain');
// Preview only. Caller must supply a DB-verified, applied crosswalk and current native rows.
// No writes, no automatic activation, no fuzzy merge of similarly named services.
const text=v=>typeof v==='string'?v.trim():'';
const object=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
const names=v=>Array.isArray(v)?v.filter(x=>typeof x==='string'&&x.trim()).map(text):[];
function reconcile({review,social,mapping},makeId=randomUUID){
 if(!mapping||mapping.status!=='applied'||!UUID.test(mapping.accountId||'')||!UUID.test(mapping.businessId||'')||!UUID.test(mapping.socialBusinessId||'')||
  review?.id!==mapping.businessId||review?.account_id!==mapping.accountId||social?.business_id!==mapping.socialBusinessId||!social.profile||!review.updated_at||!social.updated_at)throw Error('Verified current crosswalk required');
 const s=object(social.profile),rd=object(review.service_descriptions),sd=object(s.service_details);
 const fields={
  name:[review.name,s.business_name],industry:[review.industry,s.industry],
  website:[null,s.website],phone:[null,s.business_phone],contact_email:[null,s.contact_email],
  location:[review.city,s.location],description:[null,s.business_description],brand_color:[review.brand_color,null],
  brand_voice:[null,s.brand_voice],audience:[null,s.audience],differentiators:[null,s.differentiators]
 };
 const profile={},conflicts={},normalizations={};
 for(const [k,[a,b]] of Object.entries(fields)){
  const r=text(a),c=text(b);
  // Display a proposed value only. All differing, nonempty values stay explicit.
  if(r&&c&&r!==c)conflicts[k]={review:r,social:c,proposed:k==='name'?r:c};
  profile[k]=k==='name'?r||c:c||r;
 }
 // Normalize a bare domain for the draft only; preserve source value for review.
 if(profile.website&&!/^[a-z][a-z0-9+.-]*:/i.test(profile.website)){
  const original=profile.website;profile.website='https://'+original;normalizations.website={source:original,proposed:profile.website};
 }
 const services=[];
 for(const name of new Set([...names(s.services),...names(review.services)])){
  const r=text(rd[name]),c=text(sd[name]);
  if(r&&c&&r!==c)conflicts['service:'+name]={review:r,social:c,proposed:c};
  services.push({id:makeId(),name,description:c||r});
 }
 // Validate candidate shape; validation-generated IDs are replaced by stable draft IDs.
 const normalized=parsePatch({...profile,services:services.map(({name,description})=>({name,description}))});
 normalized.services=services.map((item,i)=>({...normalized.services[i],id:item.id}));
 // Do not infer that two native logo references are the same file.
 normalized.logoAssetId=null;
 return {accountId:mapping.accountId,businessId:mapping.businessId,socialBusinessId:mapping.socialBusinessId,ready:false,profile:normalized,conflicts,normalizations,
  sourceVersions:{review:review.updated_at,social:social.updated_at},
  sourceServices:{review:names(review.services),social:names(s.services)},
  extraServiceDetails:{review:Object.keys(rd).filter(k=>!names(review.services).includes(k)),social:Object.keys(sd).filter(k=>!names(s.services).includes(k))},
  needsLogoReview:!!review.has_logo||!!s.has_logo};
}
module.exports={reconcile};
