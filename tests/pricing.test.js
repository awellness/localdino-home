'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname, process.env.PRICING_TEST_FILE||'../pricing.html'),'utf8');
const cards=[...html.matchAll(/<section class="plan[^"]*" data-plan="([^"]+)">([\s\S]*?)<\/section>/g)];
const expected={review_basic:['$9.99','6b149699f1ebd38419e7a984'],review_pro:['$49','6b149c344f5353fbf32c9c8f'],social:['$139','6b31490a2904a980b888bc7b'],complete:['$149','6b31490aa17ab0498e0598bf']};
test('four product prices and live checkout wiring preserved',()=>{
 assert.deepEqual(cards.map(c=>c[1]),Object.keys(expected));
 const buttons=cards.map(c=>({dataset:{checkout:c[1]},classList:{remove(){}}}));
 vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{document:{querySelector(){return null;},querySelectorAll(){return buttons;}}});
 for(const [i,[,key,body]] of cards.entries()){
  assert.ok(body.includes('<div class="price">'+expected[key][0]+'</div>'));
  assert.ok(body.indexOf('data-checkout=') < body.indexOf('<ul>'), 'CTA must precede features');
  assert.equal(buttons[i].href,'https://web.localdino.com/payment-link/'+expected[key][1]);
  assert.equal(buttons[i].textContent,'Get started');
 }
});
test('Social has live creative features and explicit rollout / development states',()=>{
 const social=cards.find(c=>c[1]==='social')[2];
 for(const s of ['Set-it-and-forget-it Autopilot','Automated content:','Automated SEO blogs','Your own AI agent','AI research &amp; original hooks','AI-assisted videos','Smart video editor','Ask Dino','Blog Dino','competitor ad discovery','In rollout','In development'])assert.ok(social.includes(s),s);
 assert.ok(html.includes('no unlimited AI renders'));
 assert.ok(social.includes('for your approval'));
 assert.ok(html.includes("finished media generation and publishing require your approval and follow each platform's rules"));
 assert.ok(!html.includes('Each higher plan includes'));
});
test('comparison table contains all 4 plan columns and accurately distinguishes rollout rows',()=>{
 const rows=[...html.matchAll(/<tr><td class="feat">([\s\S]*?)<\/tr>/g)];
 for(const [,r] of rows)assert.equal((r.match(/<td\b/g)||[]).length,4);
 for(const label of ['Automated competitor ad discovery','AI voices and presenter video tools','Unified media library and platform-specific image sizes']){
  const row=rows.find(r=>r[1].startsWith(label))[1];
  assert.ok(row.includes('rollout-status'));
  assert.ok(!row.includes('class="yes'));
 }
 assert.ok(html.includes('Save $39/month')&&html.includes('Only $10 more'));
});

test('Review plans use accurate benefit-first copy and keep Pro automation distinct',()=>{
 const basic=cards.find(c=>c[1]==='review_basic')[2],pro=cards.find(c=>c[1]==='review_pro')[2];
 assert.ok(basic.includes('customer’s own experience'));
 assert.ok(!basic.includes('Automated review replies'));
 assert.ok(pro.includes('Your AI reputation and Google visibility agent'));
 assert.ok(pro.includes('Automated review replies')&&pro.includes('Google post Autopilot'));
 assert.ok(!html.includes('Reviews written for them by AI'));
});
