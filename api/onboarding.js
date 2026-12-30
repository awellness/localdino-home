'use strict';
const {readSession}=require('./_lib/common');
const {createBridgeRepository}=require('./_lib/hub-bridge');
const {makeOnboarding}=require('./_lib/onboarding-http');
module.exports=async(req,res)=>{
 let repository=null;
 try{if(process.env.LOCALDINO_HUB_ENABLED!=='false'&&String(process.env.SUPABASE_AUTH_URL||'').replace(/\/$/,'')==='https://eejhvgjkvtfoudyzdgzd.supabase.co')repository=createBridgeRepository({secret:process.env.LOCALDINO_HANDOFF_SECRET});}catch{}
 return makeOnboarding({readSession,repository})(req,res);
};
