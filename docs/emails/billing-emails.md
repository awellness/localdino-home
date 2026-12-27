# Local Dino billing emails (DRAFT, for owner review)

Sender name: Local Dino
Sent from GHL workflows (Review Dino location). Not yet added to any workflow or published.
Merge fields: {{contact.first_name}} (GHL). Dashboard link: https://localdino.com/dashboard

Plans: Review Dino Basic ($9.99/mo), Review Dino Pro ($49/mo), Social Dino ($139/mo), Local Dino Complete ($149/mo). Each is monthly, USD.

Access rule: payment failed means access is removed 24 hours after the failed payment.

---

## 1. Purchase confirmation

### Review Dino Basic
Subject: Welcome to Local Dino Review Dino Basic
Hi {{contact.first_name}},

Thanks for subscribing to Local Dino Review Dino Basic at $9.99 a month.

Sign in to start: https://localdino.com/dashboard

Reply to this email if you need anything.

### Review Dino Pro
Subject: Welcome to Local Dino Review Dino Pro
Hi {{contact.first_name}},

Thanks for subscribing to Local Dino Review Dino Pro at $49 a month.

Sign in to start: https://localdino.com/dashboard

Reply to this email if you need anything.

### Social Dino
Subject: Welcome to Local Dino Social Dino
Hi {{contact.first_name}},

Thanks for subscribing to Local Dino Social Dino at $139 a month.

Sign in to start: https://localdino.com/dashboard

Reply to this email if you need anything.

### Local Dino Complete
Subject: Welcome to Local Dino Complete
Hi {{contact.first_name}},

Thanks for subscribing to Local Dino Complete at $149 a month. It includes Review Dino Pro and Social Dino, with one login and one dashboard.

Sign in to start: https://localdino.com/dashboard

Reply to this email if you need anything.

---

## 2. Payment failed (24-hour warning)

Use the same text for all four plans, with the plan name filled in.

Subject: Your Local Dino payment did not go through
Hi {{contact.first_name}},

We could not process your payment for [PLAN NAME]. Your access will be removed in 24 hours unless the payment goes through.

Update your payment details here: https://localdino.com/dashboard

Reply to this email if you need help.

---

## 3. Cancelled

Use the same text for all four plans, with the plan name filled in.

Subject: Your Local Dino [PLAN NAME] subscription is cancelled
Hi {{contact.first_name}},

Your [PLAN NAME] subscription is cancelled. Your access has ended.

If you want to come back, you can subscribe again any time: https://localdino.com/dashboard

Reply to this email if you have questions.

---

## Open items before these go into GHL

1. Owner approves the copy above.
2. Owner confirms the sender name (Local Dino).
3. Then the emails are added to the GHL workflows, as drafts first, and published only after a test.
4. The Supabase sign-in emails still say "Review Dino." Those change in the Supabase dashboard (owner pastes the templates in).
