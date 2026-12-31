import { createClient } from "npm:@supabase/supabase-js@2";

// Bot-only outbound audit. Same geo-grid scan as the public audit, but:
// - requires BOT_AUDIT_KEY (no public access)
// - one scan per business (contact_id or business + city), unless force is set
// - never emails the business and never calls the public audit webhook
// Secrets: GOOGLE_PLACES_KEY, BOT_AUDIT_KEY, BOT_GHL_WEBHOOK_URL
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const KEY = Deno.env.get("GOOGLE_PLACES_KEY") || "";
const BOT_KEY = Deno.env.get("BOT_AUDIT_KEY") || "";
const GHL_URL = Deno.env.get("BOT_GHL_WEBHOOK_URL") || "";
const GRID = 5;
const RADIUS_MI = 3;
const BIAS_KM = 5;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const clean = (v: unknown, max = 200) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, max);
const digits = (v: string) => v.replace(/\D/g, "");
const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
const likeEsc = (v: string) => v.replace(/[%_\\]/g, (c) => "\\" + c);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const b: any = await req.json().catch(() => ({}));
    if (!BOT_KEY || b.key !== BOT_KEY) return json({ error: "Not allowed" }, 403);
    if (!KEY) return json({ error: "Scan is not configured" }, 500);

    const business = clean(b.business_name, 120);
    const city = clean(b.city, 80);
    const keyword = clean(b.keyword, 80);
    const contact_id = clean(b.contact_id, 60);
    const email = clean(b.email, 120).toLowerCase();
    const phone = digits(clean(b.phone, 30));
    if (!business || !city || !keyword || !contact_id) return json({ error: "business_name, city, keyword and contact_id are required" }, 400);

    // one scan per business, unless force is set
    if (!b.force) {
      const { data: byContact } = await sb.from("bot_audits").select("*").eq("contact_id", contact_id).not("result", "is", null).order("created_at", { ascending: false }).limit(1);
      const { data: byBiz } = await sb.from("bot_audits").select("*").ilike("business", likeEsc(business)).ilike("city", likeEsc(city)).not("result", "is", null).order("created_at", { ascending: false }).limit(1);
      const prior = [byContact?.[0], byBiz?.[0]].filter(Boolean).sort((a: any, c: any) => (c.created_at > a.created_at ? 1 : -1))[0];
      if (prior) return json({ already_scanned: true, view_token: prior.view_token, report_url: reportUrl(prior.view_token), check: publicView(prior) });
    }

    const viewToken = newToken();
    const { data: row, error: insErr } = await sb.from("bot_audits").insert({
      contact_id, business, city, keyword, email: email || null, phone_digits: phone || null, view_token: viewToken,
    }).select().single();
    if (insErr) throw new HttpError(500, "Could not save the audit");

    try {
      const result = await runCheck(business, keyword, city);
      await sb.from("bot_audits").update({ result, listing_name: result.business }).eq("id", row.id);
      await sendToGHL(contact_id, email, phone, business, city, keyword, viewToken, result);
      return json({ already_scanned: false, view_token: viewToken, report_url: reportUrl(viewToken), check: { keyword, city, ...result } });
    } catch (e) {
      const msg = (e as Error).message || "Scan failed";
      await sb.from("bot_audits").update({ error: msg }).eq("id", row.id);
      await sendToGHL(contact_id, email, phone, business, city, keyword, viewToken, { error: msg });
      throw e;
    }
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return json({ error: e instanceof HttpError ? e.message : "Something went wrong" }, status);
  }
});

function reportUrl(token: string) {
  return `https://localdino.com/report#scan=${token}`;
}

function newToken() {
  return crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
}

function publicView(row: any) {
  const r = row.result || {};
  return { keyword: row.keyword, city: row.city, business: r.business || row.business, error: row.error || null, ...r };
}

// find the business by name in the city; take the listing whose name matches best, else the top hit
async function findListing(name: string, city: string) {
  const res = await placesSearch(`${name} ${city}`, { fields: "places.id,places.displayName,places.location", pageSize: 20 });
  const places = res.places || [];
  const target = norm(name);
  const exact = places.find((p: any) => p.location && norm(p.displayName?.text || "") === target);
  const loose = places.find((p: any) => p.location && norm(p.displayName?.text || "").includes(target));
  return exact || loose || places.find((p: any) => p.location) || null;
}

async function runCheck(name: string, keyword: string, city: string) {
  const biz = await findListing(name, city);
  if (!biz) throw new HttpError(404, `We couldn't find a Google listing for ${name} in ${city}.`);
  const center = { lat: biz.location.latitude, lng: biz.location.longitude };
  const placeId: string = biz.id;

  const radiusKm = RADIUS_MI * 1.609;
  const step = (2 * radiusKm) / (GRID - 1);
  const dLat = step / 111.32, dLng = step / (111.32 * Math.cos((center.lat * Math.PI) / 180));
  const half = (GRID - 1) / 2;
  const grid: { lat: number; lng: number }[] = [];
  for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
    grid.push({ lat: center.lat + (half - r) * dLat, lng: center.lng + (c - half) * dLng });
  }
  const points: any[] = [];
  for (let i = 0; i < grid.length; i += 6) {
    const batch = grid.slice(i, i + 6);
    const res = await Promise.all(batch.map((p) => searchAt(keyword, city, p, placeId)));
    batch.forEach((p, j) => points.push({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6), ...res[j] }));
  }
  const ok = points.filter((p) => !p.err);
  if (!ok.length) throw new HttpError(502, points[0]?.err || "The Google search failed. Please try again later.");
  const found = ok.filter((p) => p.rank);
  return {
    business: biz.displayName?.text || name,
    matched_name: norm(biz.displayName?.text || "") === norm(name),
    grid_size: GRID,
    radius_mi: RADIUS_MI,
    points: points.map(({ lat, lng, rank }) => ({ lat, lng, rank })),
    avg_rank: +(ok.reduce((s, p) => s + (p.rank || 21), 0) / ok.length).toFixed(1),
    found_pct: Math.round((found.length / ok.length) * 100),
    top3_pct: Math.round((found.filter((p) => p.rank <= 3).length / ok.length) * 100),
  };
}

async function searchAt(keyword: string, city: string, p: { lat: number; lng: number }, placeId: string) {
  try {
    const j = await placesSearch(`${keyword} ${city}`, {
      fields: "places.id",
      pageSize: 20,
      locationBias: { circle: { center: { latitude: p.lat, longitude: p.lng }, radius: BIAS_KM * 1000 } },
    });
    const places = j.places || [];
    const idx = places.findIndex((x: any) => x.id === placeId);
    return { rank: idx >= 0 ? idx + 1 : null };
  } catch (e) {
    return { rank: null, err: String((e as Error).message).slice(0, 200) };
  }
}

async function placesSearch(textQuery: string, extra: Record<string, unknown> & { fields: string }) {
  const { fields, ...rest } = extra;
  const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": fields },
    body: JSON.stringify({ textQuery, ...rest }),
  });
  const j = await r.json();
  if (!r.ok) throw new HttpError(502, j?.error?.message || `Google error ${r.status}`);
  return j;
}

// E.164 for US/Canada numbers: 10 digits -> +1XXXXXXXXXX, 11 digits starting with 1 -> +1XXXXXXXXXX
function toE164(d: string) {
  if (!d) return "";
  if (d.length === 10) return "+1" + d;
  if (d.length === 11 && d.startsWith("1")) return "+" + d;
  return "+" + d;
}

async function sendToGHL(contact_id: string, email: string, phone: string, business: string, city: string, keyword: string, token: string, result: any) {
  if (!GHL_URL) return;
  const body = {
    contact_id,
    first_name: "",
    last_name: "",
    email,
    phone: toE164(phone),
    business: result.business || business,
    city,
    keyword,
    scan_url: reportUrl(token),
    found_pct: result.found_pct ?? "",
    top3_pct: result.top3_pct ?? "",
    avg_rank: result.avg_rank ?? "",
  };
  try {
    const r = await fetch(GHL_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) console.error("bot GHL webhook failed", r.status);
  } catch (e) {
    console.error("bot GHL webhook error", (e as Error).message);
  }
}
