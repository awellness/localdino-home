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
    const requestedPlaceId = b.place_id == null || b.place_id === "" ? "" : b.place_id;
    if (typeof requestedPlaceId !== "string" || (requestedPlaceId !== "" && !/^[A-Za-z0-9_-]{1,500}$/.test(requestedPlaceId))) return json({ error: "Invalid place_id" }, 400);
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
      const result = await runCheck(business, keyword, city, phone, requestedPlaceId);
      const { error: saveErr } = await sb.from("bot_audits").update({ result, listing_name: result.business }).eq("id", row.id);
      if (saveErr) throw new HttpError(500, "Could not save the audit");
      await sendToGHL(contact_id, email, phone, business, city, keyword, viewToken, result);
      return json({ already_scanned: false, view_token: viewToken, report_url: reportUrl(viewToken), check: { keyword, city, ...result } });
    } catch (e) {
      const msg = (e as Error).message || "Scan failed";
      await sb.from("bot_audits").update({ error: msg }).eq("id", row.id);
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
async function findOriginalListing(name: string, city: string) {
  const res = await placesSearch(`${name} ${city}`, { fields: "places.id,places.displayName,places.location", pageSize: 20 });
  const places = res.places || [];
  const target = norm(name);
  const exact = places.find((p: any) => p.location && norm(p.displayName?.text || "") === target);
  const loose = places.find((p: any) => p.location && norm(p.displayName?.text || "").includes(target));
  return exact || loose || places.find((p: any) => p.location) || null;
}

// Fallback for businesses Google omits by default, especially pure service-area businesses.
function validLocation(l: any): boolean {
  return !!l && typeof l.latitude === "number" && typeof l.longitude === "number" &&
    Number.isFinite(l.latitude) && Number.isFinite(l.longitude);
}
function businessKey(v: string) {
  const parts = v.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/['’]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
  while (parts.length > 1 && /^(llc|inc|incorporated|corp|corporation|ltd|co|company)$/.test(parts[parts.length - 1])) parts.pop();
  return parts.join("");
}
function phoneKey(v: unknown) {
  const d = digits(String(v ?? ""));
  return d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
}
function distanceKm(a: any, b: any) {
  const rad = (n: number) => n * Math.PI / 180;
  const x = rad(b.latitude - a.latitude), y = rad(b.longitude - a.longitude);
  const h = Math.sin(x / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(y / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

async function findListing(name: string, city: string, phone = "", requestedPlaceId = "") {
  let original: any = null;
  if (!requestedPlaceId) {
    original = await findOriginalListing(name, city);
    if (original) {
      const n = norm(original.displayName?.text || "");
      if (n === norm(name) || n.includes(norm(name))) return original;
    }
  }

  let cityLocation: any = undefined;
  async function getCity() {
    if (cityLocation === undefined) {
      const r = await placesSearch(city, { fields: "places.id,places.displayName,places.location,places.types", pageSize: 5 });
      const geo = ["locality", "sublocality", "sublocality_level_1", "political", "administrative_area_level_1",
        "administrative_area_level_2", "administrative_area_level_3", "postal_code", "postal_town", "neighborhood", "colloquial_area"];
      cityLocation = (r.places || []).find((c: any) => validLocation(c.location) && (c.types || []).some((t: string) => geo.includes(t)))?.location || null;
    }
    return cityLocation;
  }

  async function select(candidates: any[]) {
    const center = await getCity();
    if (!center) return null;
    const wantedPhone = phoneKey(phone);
    const wantedName = businessKey(name);
    const byPhone: any[] = [];
    const byName: any[] = [];
    const seen = new Set<string>();
    for (const c of candidates) {
      if (!c?.id || seen.has(c.id) || c.businessStatus === "CLOSED_PERMANENTLY") continue;
      seen.add(c.id);
      const hasLocation = validLocation(c.location);
      if (hasLocation) {
        if (distanceKm(center, c.location) > 50) continue;
      } else if (c.pureServiceAreaBusiness !== true) continue;
      const phones = [phoneKey(c.internationalPhoneNumber), phoneKey(c.nationalPhoneNumber)].filter(Boolean);
      if (wantedPhone.length >= 10 && phones.includes(wantedPhone)) byPhone.push(c);
      else if (wantedName && businessKey(c.displayName?.text || "") === wantedName) byName.push(c);
    }
    const unique = byPhone.length ? byPhone : byName;
    if (unique.length > 1) {
      throw new HttpError(404, `We couldn't find a Google listing for ${name} in ${city}. More than one listing matched; provide the correct place_id.`);
    }
    if (!unique.length) return null;
    const found = unique[0];
    return validLocation(found.location)
      ? { ...found, serviceArea: found.pureServiceAreaBusiness === true }
      : { ...found, location: center, serviceArea: true, cityCentered: true };
  }

  if (requestedPlaceId) {
    const getDetails = async (withPhone: boolean) => {
      const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(requestedPlaceId)}`, {
        method: "GET",
        headers: {
          "X-Goog-Api-Key": KEY,
          "X-Goog-FieldMask": "id,displayName,location,pureServiceAreaBusiness,businessStatus" +
            (withPhone ? ",internationalPhoneNumber,nationalPhoneNumber" : ""),
        },
      });
      if (r.status === 404) return null;
      const c = await r.json();
      if (!r.ok) throw new HttpError(502, c?.error?.message || `Google error ${r.status}`);
      return c;
    };
    const c = await getDetails(false);
    if (!c) return null;
    let found = await select([c]);
    if (!found && phone) {
      const detailed = await getDetails(true);
      found = detailed ? await select([detailed]) : null;
    }
    return found;
  }

  const center = await getCity();
  if (!center) return original;
  const fields = "places.id,places.displayName,places.location,places.pureServiceAreaBusiness,places.businessStatus";
  const options: Record<string, unknown> & { fields: string } = {
    fields, pageSize: 20, includePureServiceAreaBusinesses: true,
    locationBias: { circle: { center, radius: 50000 } },
  };
  const first = await placesSearch(`${name} ${city}`, options);
  let found = await select(first.places || []);
  if (found) return found;

  if (phone) {
    const r = await placesSearch(toE164(phone), { ...options, fields: fields + ",places.internationalPhoneNumber,places.nationalPhoneNumber" });
    // A phone search must confirm the same phone, not just a similar name.
    const confirmed = (r.places || []).filter((c: any) =>
      [phoneKey(c.internationalPhoneNumber), phoneKey(c.nationalPhoneNumber)].includes(phoneKey(phone)) && phoneKey(phone).length >= 10);
    found = await select(confirmed);
    if (found) return found;
  }

  if (!original) {
    const state = city.includes(",") ? city.split(",").slice(1).join(",").trim() : "";
    const r = await placesSearch(state ? `${name} ${state}` : name, options);
    found = await select(r.places || []);
    if (found) return found;
  }
  return original;
}

async function runCheck(name: string, keyword: string, city: string, phone = "", requestedPlaceId = "") {
  const biz = await findListing(name, city, phone, requestedPlaceId);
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
    const res = await Promise.all(batch.map((p) => searchAt(keyword, city, p, placeId, biz.serviceArea === true)));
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
    ...(biz.cityCentered ? { center_source: "city" } : {}),
    points: points.map(({ lat, lng, rank }) => ({ lat, lng, rank })),
    avg_rank: +(ok.reduce((s, p) => s + (p.rank || 21), 0) / ok.length).toFixed(1),
    found_pct: Math.round((found.length / ok.length) * 100),
    top3_pct: Math.round((found.filter((p) => p.rank <= 3).length / ok.length) * 100),
  };
}

async function searchAt(keyword: string, city: string, p: { lat: number; lng: number }, placeId: string, includeServiceArea = false) {
  try {
    const j = await placesSearch(`${keyword} ${city}`, {
      fields: "places.id",
      pageSize: 20,
      locationBias: { circle: { center: { latitude: p.lat, longitude: p.lng }, radius: BIAS_KM * 1000 } },
      ...(includeServiceArea ? { includePureServiceAreaBusinesses: true } : {}),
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
  if (!result || result.error || !Array.isArray(result.points) || result.points.length === 0 ||
      ![result.found_pct, result.top3_pct, result.avg_rank].every((v: unknown) => typeof v === "number" && Number.isFinite(v))) return;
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
