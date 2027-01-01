// Offline tests: every Supabase, Google and GHL call is mocked.
// Run: node --test tests/bot-audit.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";

const sourcePath = process.env.BOT_AUDIT_SOURCE ||
  fileURLToPath(new URL("../supabase/functions/bot-audit/index.ts", import.meta.url));
const js = stripTypeScriptTypes(fs.readFileSync(sourcePath, "utf8")
  .replace(/^import .*createClient.*$/m, "")
  .replace("constructor(public status: number, msg: string) { super(msg); }",
    "constructor(status: number, msg: string) { super(msg); this.status = status; }"));

const city = { latitude: 39.9537, longitude: -74.1979 };
const businesses = [
  { name: "Michael P DiRosa Plumbing", phone: "+17324777785", id: "fixture-dirosa" },
  { name: "New Jersey Water Heaters", phone: "+17322571699", id: "fixture-water" },
  { name: "Rapid Repair Services", phone: "+16092157534", id: "fixture-rapid" },
  { name: "Robert T Garon Plumbing", phone: "+17324771876", id: "fixture-garon" },
];
const sab = (b) => ({ id: b.id, displayName: { text: b.name }, pureServiceAreaBusiness: true, internationalPhoneNumber: b.phone });
const storefront = { id: "storefront", displayName: { text: "Swift Home Service" }, location: { latitude: 39.97, longitude: -74.18 } };
const wrong = { id: "wrong", displayName: { text: "Completely Different Plumbing" }, pureServiceAreaBusiness: true };
const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function harness(opts = {}) {
  let handler;
  const rows = opts.rows || [];
  const searches = [], details = [], webhooks = [];
  const sb = {
    from(table) {
      assert.equal(table, "bot_audits");
      let op = "select", value;
      const filters = [];
      const matches = (r) => filters.every((f) => f(r));
      const run = () => {
        if (op === "insert") {
          const row = { id: "row-" + (rows.length + 1), result: null, created_at: String(rows.length), ...value };
          rows.push(row);
          return { data: row, error: null };
        }
        if (op === "update") {
          if (opts.saveError && value.result) return { data: null, error: { message: "save failed" } };
          rows.filter(matches).forEach((r) => Object.assign(r, value));
          return { data: null, error: null };
        }
        return { data: rows.filter(matches), error: null };
      };
      const q = {
        select() { return q; },
        eq(k, v) { filters.push((r) => r[k] === v); return q; },
        ilike(k, v) { filters.push((r) => String(r[k]).toLowerCase() === String(v).toLowerCase()); return q; },
        not(k, _op, v) { filters.push((r) => r[k] != v); return q; },
        order() { return q; },
        limit() { return q; },
        insert(v) { op = "insert"; value = v; return q; },
        update(v) { op = "update"; value = v; return q; },
        single() { return Promise.resolve(run()); },
        then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
      };
      return q;
    },
  };
  async function fetchMock(url, init = {}) {
    if (url === "https://ghl.invalid/webhook") {
      webhooks.push(JSON.parse(init.body));
      assert.ok(opts.allowLegacyFailure || rows.some((r) => r.result), "webhook requires a saved result");
      if (opts.webhookError) throw new Error("webhook unavailable");
      return response({ ok: true });
    }
    if (url === "https://places.googleapis.com/v1/places:searchText") {
      const body = JSON.parse(init.body);
      searches.push({ ...body, fields: init.headers["X-Goog-FieldMask"] });
      if (opts.lookupError) return response({ error: { message: "Google unavailable" } }, 500);
      if (body.textQuery === "plumber Toms River, NJ") {
        if (opts.gridError) return response({ error: { message: "Grid unavailable" } }, 500);
        const id = opts.rankId || businesses[0].id;
        const target = businesses.find((b) => b.id === id);
        const visible = !target || body.includePureServiceAreaBusinesses === true;
        return response({ places: opts.notRanked || !visible ? [{ id: "competitor" }] : [{ id: "competitor" }, { id }] });
      }
      if (body.textQuery === "Toms River, NJ") {
        return response({ places: opts.noCity ? [] : [{ id: "city", displayName: { text: "Toms River" }, location: city, types: ["locality", "political"] }] });
      }
      if (!body.includePureServiceAreaBusinesses) {
        if (opts.original) return response({ places: opts.original });
        if (body.textQuery === "Swift Home Service Toms River, NJ") return response({ places: [storefront] });
        return response({});
      }
      if (opts.fallback) return response({ places: opts.fallback(body) || [] });
      return response({ places: (opts.listings || []).slice() });
    }
    if (url.startsWith("https://places.googleapis.com/v1/places/")) {
      const id = decodeURIComponent(url.split("/").pop());
      details.push(id);
      const c = (opts.listings || [storefront]).find((x) => x.id === id);
      if (!c) return response({ error: { message: "not found" } }, 404);
      const out = { ...c };
      if (!init.headers["X-Goog-FieldMask"].includes("internationalPhoneNumber")) delete out.internationalPhoneNumber;
      return response(out);
    }
    throw new Error("Unexpected network request: " + url);
  }
  const env = {
    SUPABASE_URL: "https://db.invalid", SUPABASE_SERVICE_ROLE_KEY: "test",
    GOOGLE_PLACES_KEY: "test", BOT_AUDIT_KEY: "test-bot", BOT_GHL_WEBHOOK_URL: "https://ghl.invalid/webhook",
  };
  const context = vm.createContext({
    createClient: () => sb, Deno: { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } },
    fetch: fetchMock, Response, Request, crypto, console: { ...console, error() {} },
  });
  vm.runInContext(js, context);
  async function scan(overrides = {}) {
    const body = {
      key: "test-bot", business_name: businesses[0].name, city: "Toms River, NJ", keyword: "plumber",
      contact_id: "test-contact", phone: businesses[0].phone, ...overrides,
    };
    const r = await handler(new Request("https://function.invalid", { method: "POST", body: JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  }
  return { scan, rows, searches, details, webhooks, context };
}

for (const b of businesses) {
  test(b.name + ": service-area listing resolves and is included in ranking", async () => {
    const h = harness({ listings: [wrong, sab(b)], rankId: b.id });
    const r = await h.scan({ business_name: b.name, phone: b.phone });
    assert.equal(r.status, 200);
    assert.equal(r.body.check.business, b.name);
    assert.equal(r.body.check.found_pct, 100);
    assert.equal(r.body.check.top3_pct, 100);
    assert.equal(r.body.check.center_source, "city");
    const grid = h.searches.filter((s) => s.textQuery === "plumber Toms River, NJ");
    assert.equal(grid.length, 25);
    assert.ok(grid.every((s) => s.includePureServiceAreaBusinesses === true));
    assert.equal(grid[12].locationBias.circle.center.latitude, city.latitude);
    assert.equal(grid[12].locationBias.circle.center.longitude, city.longitude);
    assert.equal(h.webhooks.length, 1);
    assert.equal(h.webhooks[0].business, b.name);
    assert.equal(h.webhooks[0].found_pct, 100);
    assert.ok(!h.searches.some((s) => s.fields.includes("PhoneNumber")), "name match uses lower-cost fields");
  });
}

test("existing storefront lookup and ranking remain unchanged", async () => {
  const h = harness({ rankId: "storefront" });
  const r = await h.scan({ business_name: "Swift Home Service" });
  assert.equal(r.status, 200);
  assert.equal(h.searches.length, 26);
  assert.ok(h.searches.every((s) => !s.includePureServiceAreaBusinesses));
  assert.deepEqual(Object.keys(h.searches[0]).sort(), ["fields", "pageSize", "textQuery"]);
  assert.equal(r.body.check.points[12].lat, storefront.location.latitude);
  assert.equal(r.body.check.center_source, undefined);
  assert.equal(h.webhooks.length, 1);
});

test("successful scan with zero visibility still posts to GHL", async () => {
  const h = harness({ listings: [sab(businesses[0])], notRanked: true });
  const r = await h.scan();
  assert.equal(r.status, 200);
  assert.equal(h.webhooks.length, 1);
  assert.equal(h.webhooks[0].found_pct, 0);
});

test("phone match resolves a differently named listing", async () => {
  const b = businesses[0];
  const listing = { ...sab(b), displayName: { text: "Di Rosa Heating" } };
  const h = harness({ fallback: (q) => q.textQuery === b.phone ? [wrong, listing] : [wrong] });
  const r = await h.scan();
  assert.equal(r.status, 200);
  assert.equal(r.body.check.business, "Di Rosa Heating");
  assert.equal(h.webhooks.length, 1);
});

test("phone search rejects a different or missing phone", async () => {
  const b = businesses[0];
  const h = harness({ fallback: (q) => q.textQuery === b.phone ? [
    { ...wrong, internationalPhoneNumber: "+17325550100" }, { ...wrong, id: "none" },
  ] : [] });
  assert.equal((await h.scan()).status, 404);
  assert.equal(h.webhooks.length, 0);
});

test("wider name and state search resolves the business", async () => {
  const b = businesses[0];
  const h = harness({ fallback: (q) => {
    assert.equal(q.locationBias.circle.radius, 50000);
    return q.textQuery === b.name + " NJ" ? [sab(b)] : [];
  } });
  assert.equal((await h.scan({ phone: "" })).status, 200);
});

test("explicit place_id resolves a service-area business", async () => {
  const b = businesses[0];
  const h = harness({ listings: [sab(b)] });
  const r = await h.scan({ place_id: b.id });
  assert.equal(r.status, 200);
  assert.deepEqual(h.details, [b.id]);
  assert.equal(r.body.check.business, b.name);
});

test("explicit place_id rejects invalid, missing and mismatched businesses", async () => {
  const invalid = harness();
  assert.equal((await invalid.scan({ place_id: "../other" })).status, 400);
  assert.equal(invalid.rows.length, 0);
  for (const id of ["missing", "storefront"]) {
    const h = harness({ listings: [storefront] });
    assert.equal((await h.scan({ place_id: id })).status, 404);
    assert.equal(h.webhooks.length, 0);
  }
});

test("explicit place_id accepts a phone-confirmed name variation", async () => {
  const listing = { ...sab(businesses[0]), displayName: { text: "Another Trade Name" } };
  const h = harness({ listings: [listing] });
  assert.equal((await h.scan({ place_id: listing.id })).status, 200);
  assert.equal(h.details.length, 2);
});

test("confident fallback replaces an unrelated initial top hit", async () => {
  const unrelated = { id: "unrelated", displayName: { text: "Other Store" }, location: city };
  const h = harness({ original: [unrelated], listings: [sab(businesses[0])] });
  const r = await h.scan();
  assert.equal(r.status, 200);
  assert.equal(r.body.check.business, businesses[0].name);
});

test("unrelated initial top hit remains the legacy fallback if no confident match exists", async () => {
  const unrelated = { id: "unrelated", displayName: { text: "Other Store" }, location: city };
  const h = harness({ original: [unrelated], listings: [wrong], rankId: "unrelated" });
  const r = await h.scan();
  assert.equal(r.status, 200);
  assert.equal(r.body.check.business, "Other Store");
  assert.equal(r.body.check.matched_name, false);
});

const rejected = [
  ["no results", []],
  ["unrelated business", [wrong]],
  ["ambiguous duplicate names", [sab(businesses[0]), { ...sab(businesses[0]), id: "duplicate" }]],
  ["same name far away", [{ ...sab(businesses[0]), pureServiceAreaBusiness: false, location: { latitude: 34.05, longitude: -118.24 } }]],
  ["closed business", [{ ...sab(businesses[0]), businessStatus: "CLOSED_PERMANENTLY" }]],
  ["missing location on a non-service-area business", [{ ...sab(businesses[0]), pureServiceAreaBusiness: false }]],
];
for (const [label, listings] of rejected) {
  test("404 and no GHL post: " + label, async () => {
    const h = harness({ listings });
    const r = await h.scan({ phone: "" });
    assert.equal(r.status, 404);
    assert.equal(h.webhooks.length, 0);
    assert.equal(h.rows[0].result, null);
    assert.ok(h.rows[0].error);
    // Retrying a failed scan does not require force.
    const retry = await h.scan({ phone: "" });
    assert.equal(retry.status, 404);
  });
}

for (const [label, opts] of [
  ["lookup API error", { lookupError: true }],
  ["all grid searches fail", { gridError: true }],
  ["result cannot be saved", { saveError: true }],
  ["city cannot be located", { noCity: true }],
]) {
  test("no GHL post: " + label, async () => {
    const h = harness({ listings: [sab(businesses[0])], ...opts });
    const r = await h.scan();
    assert.ok(r.status >= 400);
    assert.equal(h.webhooks.length, 0);
    assert.ok(h.rows[0].error);
  });
}

test("webhook helper refuses incomplete or error results", async () => {
  const h = harness({ allowLegacyFailure: true });
  for (const result of [null, {}, { error: "failed" }, { points: [], found_pct: 0, top3_pct: 0, avg_rank: 21 },
    { error: "failed", points: [{}], found_pct: 0, top3_pct: 0, avg_rank: 21 }]) {
    await h.context.sendToGHL("c", "", "", "business", "city", "plumber", "token", result);
  }
  assert.equal(h.webhooks.length, 0);
});

test("cached successful scan does not post again", async () => {
  const h = harness({ listings: [sab(businesses[0])] });
  assert.equal((await h.scan()).status, 200);
  const again = await h.scan();
  assert.equal(again.body.already_scanned, true);
  assert.equal(h.webhooks.length, 1);
});
