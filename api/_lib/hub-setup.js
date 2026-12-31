'use strict';
const SETUP_STATES=Object.freeze(['business_not_created','profile_missing','owner_approval_required','complete']);
const MACHINE_CODES=Object.freeze(['not_signed_in','hub_unavailable',...SETUP_STATES]);
const HTTP_STATUS=Object.freeze({
 not_signed_in:401,
 hub_unavailable:503,
 business_not_created:409,
 profile_missing:409,
 owner_approval_required:409,
 complete:200
});
const FRIENDLY=Object.freeze({
 not_signed_in:'Sign in to Local Dino.',
 hub_unavailable:'Temporarily unavailable, try again.',
 business_not_created:'Create your business to start shared setup.',
 profile_missing:'Setting up your shared profile',
 owner_approval_required:'Ask the business owner to finish setup.',
 complete:'Shared business profile'
});
function isSetupState(v){return SETUP_STATES.includes(v);}
function isMachineCode(v){return MACHINE_CODES.includes(v);}
function statusFor(code){return Object.hasOwn(HTTP_STATUS,code)?HTTP_STATUS[code]:503;}
function friendlyFor(code){return Object.hasOwn(FRIENDLY,code)?FRIENDLY[code]:FRIENDLY.hub_unavailable;}
function normalizeSetup(raw){
 const state=isSetupState(raw?.state)?raw.state:'hub_unavailable';
 return {
  state,
  code:state,
  businessId:typeof raw?.businessId==='string'?raw.businessId:null,
  businessName:typeof raw?.businessName==='string'?raw.businessName:null,
  accountId:typeof raw?.accountId==='string'?raw.accountId:null,
  role:typeof raw?.role==='string'?raw.role:null,
  social_mapping_missing:raw?.social_mapping_missing===true
 };
}
function codeFromError(err){
 if(err?.code&&isMachineCode(err.code))return err.code;
 if(err?.status===401)return 'not_signed_in';
 if(err?.status===503)return 'hub_unavailable';
 return null;
}
module.exports={SETUP_STATES,MACHINE_CODES,HTTP_STATUS,FRIENDLY,isSetupState,isMachineCode,statusFor,friendlyFor,normalizeSetup,codeFromError};
