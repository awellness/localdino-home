import { createBridge } from "./bridge.mjs";
Deno.serve(createBridge({
 secret: Deno.env.get("LOCALDINO_HANDOFF_SECRET"),
 url: Deno.env.get("SUPABASE_URL"),
 key: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
 // Existing ready profiles only; canonical RPC verifies current membership and revision.
 writeEnabled: true,
}));
