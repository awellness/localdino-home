# Local Dino project memory

Master notes for Local Dino: the localdino.com sales site, the free rank check, and the payment and access setup. Review Dino and Social Dino have their own memory files; add their details there.

## 1. localdino.com (this repo: awellness/localdino-home)

### Pages
- `index.html`: home page.
- `pricing.html`: main sales page at /pricing. Four price cards in one row. Each card has Get started and Learn more links. Includes the free rank check and the results view.
- `free-check.html`: standalone fallback page with the same rank check. It does not yet draw the map.
- `vercel.json`: clean URLs. Hosted on Vercel. Merged commits deploy automatically. Vercel's free plan allows 100 deployments per day.

### Changes made
- Header: logo sits left of "Get Found." Header size reduced.
- Price cards: all four in one row on desktop.
- Learn more links scroll to the matching section on the same page.
- Free rank check on the pricing page: a real map with colored markers (green 1-3, orange 4-10, red 11 or lower or not shown), a blue marker for the business, and a "20+" label when the rank is not in the top results. Uses Leaflet and OpenStreetMap tiles.
- Placeholders are generic: "Your business name", "e.g. dentist", "City, State", "yourwebsite.com".
- Favicon added to the pricing page.

### Free rank check (Supabase edge function `free-rank-check`, version 6)
- Inputs: business name, keyword, city, website, contact fields, and consent.
- Finds the listing by searching "name city," then "domain city," matching on the website domain.
- Scans a 5 x 5 grid over a 3-mile radius around the business, using a soft 5 km location bias.
- One completed check per person. Failed checks do not block a retry.
- Daily limit of 5 checks per IP address.
- Scan history: v3 added name search. v4 let failed checks retry. v5 used a hard rectangle, which undercounted. v6 went back to the soft bias, and the user confirmed it matches the rank shown in the app.

### Lead magnet workflow
- GoHighLevel (GHL) webhook sends new free check leads to the Review Dino sub-account contact list.

## 2. Payments and access

### Products and prices
- Review Dino Basic and Pro: per-location plans, sold through GHL payment links.
- Review Dino Agency: separate plan. Do not change or cancel awellness@gmail.com's agency plan.
- Social Dino: $139/mo.
- Local Dino Complete: $149/mo. Includes Review Dino Pro and Social Dino.
- Coupon `LOCAL50` (50% off, all products). Not yet tested.
- Stripe account: Genie Depot LLC. This account is shared with other businesses, so only the product IDs listed below unlock access.

### Stripe product IDs
- Live: Social Dino `prod_Vt6YUuUx4cIzvW`; Local Dino Complete `prod_Vt6YSD5XNiXzLL`; Review Dino Pro `prod_Vkt7cuL9apLWzF`; Review Dino Basic `prod_Vkt7m8PbNBipsk`.
- Test: Social Dino `prod_Vt6YZeQP0b5UwG`; Local Dino Complete `prod_Vt6YNYDdSLVHKZ`; Review Dino Pro `prod_Vkt7kSDslpG7ac`; Review Dino Basic `prod_Vkt7mTsX3YdqYI`.
- The Supabase secret `REVIEW_APP_STRIPE_IDS` holds all eight IDs.

### Supabase (project `eejhvgjkvtfoudyzdgzd`)
- Tables: `subscriptions` (email, status, plan, source, Stripe customer and subscription IDs, extra_locations, updated_at) and `free_rank_checks`.
- Edge functions:
  - `ghl-access` (version 34): takes key, status, source, and plan. Grants or removes access. On a paid plan it cancels the email's other Stripe subscriptions for the same product group. Ignores cancel tags while Stripe still shows an active plan.
  - `stripe-webhook` (version 4): handles live and test subscription events. Live events use the live Stripe key and the live signing secret. Test events use the test key and the test signing secret, if both are set. Writes status to `subscriptions` with source `stripe`.
  - `billing-portal` (review-dino repo): opens the Stripe Customer Portal for the logged-in owner, for in-app cancellation.
- Secrets in use (values are kept in Supabase only, never in chat): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `REVIEW_APP_STRIPE_IDS`, `STRIPE_SECRET_KEY_TEST` (added Dec 29), `STRIPE_WEBHOOK_TEST_SECRET` (added Dec 29).

### Stripe webhook endpoints
- "Local Dino Webhook" (live): URL `https://eejhvgjkvtfoudyzdgzd.supabase.co/functions/v1/stripe-webhook`. Three subscription events, Snapshot payload. No deliveries yet.
- Test-mode endpoint: created Dec 29, same URL and events. Signing secret saved to Supabase as `STRIPE_WEBHOOK_TEST_SECRET`.
- Reachability: the URL returns "Bad signature" to a browser visit, which means the function is live and rejects unsigned requests.

### GHL workflows (Review Dino folder)
- Complete Paid `51a1bbad-c081-45db-8e43-1c68a532f8f7`: adds tags `local dino complete – paid`, `review dino pro – paid`, `social dino – paid`. Sends plan `complete`.
- Social Dino Paid `cd514943-9c99-42f9-8181-79b7925200c0`: plan `social`. Real key saved.
- Paid Basic `52d866ce-857a-4ff3-b07a-6d7a5e87aa43`; Paid Pro `c97caaa6-5be0-4e70-a5a2-d218545c2899`.
- Review Dino Access Pro `cf371be7-e97c-437b-af23-e89eac907a57`: plan `review_pro`. Its trigger is the plain tag `review dino pro`. Do not add that plain tag to Complete buyers, because it would remove Complete access.
- Review Dino Access `8061188b-db77-48e4-aef3-b81e92c89ca1`.
- Review Dino Access Revoke `4a31adea-5ce9-4262-86bf-313636e811f7`: sends a cancellation email, "Your Review Dino access has been cancelled." Calls `status=canceled`.
- Payment failed `362192b1-3fb9-4b81-b88d-1f9e390295ef`; Cancelled `190c6ada-786c-47b5-9387-8fffc3db32d3` (still needs Social and Complete triggers).
- GHL emails send from awellness@gmail.com as "Review Dino." The receipt sender is "Local Dino."

### Test status
- Basic test purchase on awellness+22@gmail.com: worked. Access became active with plan `basic`, source `ghl`.
- Revoke tag on that test account: the cancellation email arrived, but access stayed active, because Stripe still showed the subscription as active. This is why the Stripe webhook is needed.
- Not yet tested: Complete, Social, Pro purchases; coupon; in-app cancel through the billing portal.
- Not yet verified: whether the Stripe Customer Portal is turned on (`billing-portal` needs it), and whether the $9.99/mo Basic test price matches the pricing page.

### Next steps
1. Confirm the test-mode `STRIPE_SECRET_KEY_TEST` value is saved (the Secret key, `sk_test_...XGQH`).
2. Update `stripe-webhook` to be confirmed working with the test endpoint, then test a cancel in test mode.
3. Test the Complete, Social, and Pro purchases without the coupon. Check the tags and the `subscriptions` row for each.
4. Set the business name on the GHL payment pages (still says "Review Dino" for all products).
5. Update the Supabase auth email templates (still say "Review Dino").
6. Add Social and Complete triggers to the Cancelled workflow.
7. Start Social Dino feature and onboarding testing.

### Open decisions
- Whether Complete buyers should get the Pro access email.
- Payment page business name.
- Whether `free-check.html` should get the same map as `pricing.html`.

## Housekeeping
- Remote branch `fix/pricing-cards-top` still exists (safe to delete; delete returned 403).
- Delete the "Test Lead" contact in GHL once confirmed.
