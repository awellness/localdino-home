import {createCatalog} from "./media-catalog.mjs";
Deno.serve(createCatalog({url:Deno.env.get("SUPABASE_URL"),key:Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),secret:Deno.env.get("LOCALDINO_HANDOFF_SECRET")}));
