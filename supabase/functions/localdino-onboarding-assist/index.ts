import {createAssist} from "./assist.mjs";
Deno.serve(createAssist({secret:Deno.env.get("LOCALDINO_HANDOFF_SECRET"),url:Deno.env.get("SUPABASE_URL"),key:Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),apiKey:Deno.env.get("ANTHROPIC_API_KEY"),model:(Deno.env.get("HELPER_MODEL")||Deno.env.get("AI_MODEL")||"claude-haiku-5-5").trim().replace(/["']/g,"")}));
