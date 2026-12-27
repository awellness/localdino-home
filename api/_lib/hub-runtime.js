'use strict';
// Jersey pilot: signed transport by default; explicit false disables it.
// Only ready, currently authorized businesses can edit.
const {readSession}=require('./common');
const {makeHandler}=require('./hub-http');
const {createPostgrestRepository}=require('./hub-postgrest');
const {createBridgeRepository}=require('./hub-bridge');
function handler(kind){
 let repository=null;
 if(process.env.LOCALDINO_HUB_ENABLED!=='false'){
  try{
   const url=String(process.env.SUPABASE_AUTH_URL||'').replace(/\/$/,'');
   // The canonical Review Dino project is the only permitted storage target.
   if(url==='https://eejhvgjkvtfoudyzdgzd.supabase.co'){
    repository=process.env.LOCALDINO_HUB_TRANSPORT==='postgrest'
      ?createPostgrestRepository({url,key:process.env.LOCALDINO_HUB_SERVICE_ROLE_KEY})
      :createBridgeRepository({secret:process.env.LOCALDINO_HANDOFF_SECRET});
   }
  }catch{/* fail closed; never log secrets */}
 }
 return makeHandler({kind,readSession,repository,logoChangesEnabled:false});
}
module.exports={handler};
