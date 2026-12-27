import { workerGateway } from "./worker-gateway.mjs";
Deno.serve(workerGateway({
 secret:Deno.env.get("LOCALDINO_HANDOFF_SECRET"),
 url:Deno.env.get("SUPABASE_URL"),
 key:Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
}));
