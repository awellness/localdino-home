'use strict';
// The deployment entry point deliberately refuses data access until the
// canonical account mapping, repository transactions and backups are approved.
// Never use an in-memory fixture or email fallback in production.
const {readSession}=require('./common');
const {makeHandler}=require('./hub-http');
function handler(kind){return makeHandler({kind,readSession,repository:null});}
module.exports={handler};
