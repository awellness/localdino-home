'use strict';
// Off unless explicitly enabled after migrations, verified initial records,
// current role checks, and real synchronization adapters have been tested.
const {readSession}=require('./common');
const {makeHandler}=require('./hub-http');
const {createPostgrestRepository}=require('./hub-postgrest');
function handler(kind){
 let repository=null;
 if(process.env.LOCALDINO_HUB_ENABLED==='true'){
  try{
   const url=String(process.env.SUPABASE_AUTH_URL||'').replace(/\/$/,'');
   // The canonical Review Dino project is the only permitted storage target.
   if(url==='https://eejhvgjkvtfoudyzdgzd.supabase.co'){
    repository=createPostgrestRepository({url,key:process.env.LOCALDINO_HUB_SERVICE_ROLE_KEY});
   }
  }catch{/* fail closed; never log secrets */}
 }
 return makeHandler({kind,readSession,repository});
}
module.exports={handler};
