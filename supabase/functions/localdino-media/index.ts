import {createMediaGateway} from "./media-gateway.mjs";
Deno.serve(createMediaGateway({
 url:Deno.env.get("SUPABASE_URL"),
 key:Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
 secret:Deno.env.get("LOCALDINO_HANDOFF_SECRET"),
}));
