import { createBridge } from "./bridge.mjs";
Deno.serve(createBridge({
 secret: Deno.env.get("LOCALDINO_HANDOFF_SECRET"),
 url: Deno.env.get("SUPABASE_URL"),
 key: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
 // Read-only until product synchronization and initial profile are verified.
 writeEnabled: false,
}));
