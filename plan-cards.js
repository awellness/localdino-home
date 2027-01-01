'use strict';

// Canonical customer-facing plan copy. Keep in sync with pricing.html plan cards.
// Internal keys such as review_pro / advanced stay unchanged; display name is Review Dino Pro.
const PLAN_CARDS = {
  review_basic: {
    name: 'Review Dino Basic',
    price: '$9.99',
    per: '/mo',
    description: 'Make getting genuine customer reviews effortless.',
    features: [
      '<strong>Your own review page &amp; QR code</strong> — make it easy for customers to share feedback',
      'Unlimited customers and reviews',
      '<strong>AI-assisted review writing</strong> based on each customer’s own experience',
      'Relevant service and location details, in the customer’s own review'
    ]
  },
  review_pro: {
    name: 'Review Dino Pro',
    price: '$49',
    per: '/mo',
    description: 'Your AI reputation and Google visibility agent.',
    features: [
      'Everything in Basic',
      '<strong>Automated review replies</strong> — approve or auto-post',
      '<strong>Google post Autopilot</strong> — automatically prepare posts with photos',
      'See where you rank on Google Maps with heat maps',
      'Find opportunities against your top three competitors',
      'Track AI search visibility in ChatGPT, Claude and Gemini',
      'One-click Google profile improvements'
    ]
  },
  social: {
    name: 'Social Dino',
    price: '$139',
    per: '/mo',
    description: 'Your AI marketing agent. Set it once. Let Dino do the work.',
    features: [
      '<strong>Set-it-and-forget-it Autopilot</strong> — choose your services and schedule once',
      '<strong>Automated content:</strong> video, carousel and image post drafts for your approval',
      '<strong>Automated SEO blogs</strong> — approve and publish to WordPress with Blog Dino',
      '<strong>Your own AI agent</strong> (Ask Dino) — give instructions, get ideas and create content',
      'Automated AI research &amp; original hooks for your services',
      'AI-assisted videos &amp; Smart video editor: cuts, captions and B-roll',
      'Upload your own clips and voice recordings',
      'Facebook, Instagram &amp; TikTok — approve and schedule connected posts'
    ],
    rollout: [
      { label: 'In rollout', text: 'Automated competitor ad discovery, AI voiceovers and presenters are rolling out to some workspaces.' },
      { label: 'In development', text: 'Unified media library with platform-specific image sizes.' }
    ]
  },
  complete: {
    name: 'Local Dino Complete',
    price: '$149',
    per: '/mo',
    callout: 'Only $10 more than Social Dino. Save $39/month versus buying both separately.',
    features: [
      '<strong>Everything in Social Dino</strong> — automated content creation, video editor and your AI agent',
      'Automated SEO blogs and WordPress publishing',
      '<strong>Everything in Review Dino Pro</strong> — automated Google posts, review replies and profile tools',
      'Maps rankings, competitor gap and AI search visibility',
      'One login and business workspace'
    ],
    rollout: [
      { label: 'Same Social Dino rollout', text: 'Provider integrations and the unified media library are subject to the same availability as Social Dino.' }
    ]
  }
};

function planCardInner(plan, buttonHtml) {
  const card = PLAN_CARDS[plan];
  const features = card.features.map(item => `<li>${item}</li>`).join('');
  const description = card.description ? `<p class="card-intro">${card.description}</p>` : '';
  const callout = card.callout ? `<div class="callout">${card.callout}</div>` : '';
  const rollout = card.rollout
    ? `<div class="rollout">${card.rollout.map(item => `<strong>${item.label}</strong><p>${item.text}</p>`).join('')}</div>`
    : '';
  return `<h3>${card.name}</h3><div class="price"><strong class="amount">${card.price}</strong> <small>${card.per}</small></div>${description}${callout}<ul>${features}</ul>${rollout}${buttonHtml}`;
}

function renderPlanCards(root) {
  if (!root) return;
  root.querySelectorAll('[data-plan-card]').forEach(card => {
    const plan = card.getAttribute('data-plan-card');
    const button = card.querySelector('[data-plan-button]');
    if (!PLAN_CARDS[plan] || !button) return;
    card.innerHTML = planCardInner(plan, button.outerHTML);
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PLAN_CARDS, planCardInner, renderPlanCards };
}
if (typeof document !== 'undefined') {
  document.querySelectorAll('[data-plan-cards]').forEach(renderPlanCards);
}
