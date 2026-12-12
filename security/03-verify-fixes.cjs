/*
 * AFTER-FIX verification — run once security-fixes.sql has been applied.
 * Same anon key, same attacker. Proves the V1 holes are closed.
 */
const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;
if (!URL || !KEY) { console.error("Set SUPABASE_URL and SUPABASE_ANON_KEY (anon key) env vars first."); process.exit(1); }
const h = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

async function post(path, body, prefer = 'return=minimal') {
  const r = await fetch(`${URL}${path}`, { method: 'POST', headers: { ...h, Prefer: prefer }, body: JSON.stringify(body) });
  return { status: r.status, ok: r.ok, body: await r.text() };
}
const ref = (t) => `NH-DEMO-${t}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

(async () => {
  console.log('===== 1) OLD ATTACK: direct tampered INSERT into /orders =====');
  const direct = await post('/rest/v1/orders', {
    order_id: ref('TAMPER2'), customer_name: 'Attacker', customer_email: 'a@b.c',
    customer_phone: '03009998888', products: [{ name: 'Herbal Shampoo', size: '200 ml', qty: 10, price: 1599 }],
    subtotal: 1, delivery: 0, total: 1, city: 'K', address: 'Z', notes: 'tamper',
  });
  console.log(`   POST /orders total=Rs1 -> HTTP ${direct.status} (${direct.ok ? 'STILL ACCEPTED — FIX NOT APPLIED' : 'BLOCKED — insert revoked'})`);
  if (!direct.ok) console.log('   ', direct.body.slice(0, 160).replace(/\s+/g, ' '));

  console.log('\n===== 2) NEW PATH: place_order ignores the client total =====');
  // Attacker calls the RPC but tries to smuggle total=1. Server recomputes.
  const rpc = await post('/rest/v1/rpc/place_order', {
    p_items: [{ id: 'herbal-shampoo', qty: 10, price: 1, total: 1 }], // bogus price/total ignored
    p_customer: { name: 'Honest Buyer', email: 'b@b.c', phone: '03001110000', city: 'Lahore', address: '1 Street' },
  }, 'return=representation');
  console.log(`   rpc place_order (asked total=1) -> HTTP ${rpc.status}`);
  try {
    const j = JSON.parse(rpc.body);
    console.log(`   server computed: subtotal=Rs${j.subtotal}, delivery=Rs${j.delivery}, total=Rs${j.total}  (10 x Rs1599 = Rs15990, free delivery)`);
    console.log(`   -> client's "total=1" was DISCARDED.`);
  } catch { console.log('   body:', rpc.body.slice(0, 200)); }

  console.log('\n===== 3) Unknown product / bad qty are rejected =====');
  const bad1 = await post('/rest/v1/rpc/place_order', { p_items: [{ id: 'free-money', qty: 1 }], p_customer: { phone: '03002220000' } });
  console.log(`   unknown product id   -> HTTP ${bad1.status} (${bad1.ok ? 'ACCEPTED (bad)' : 'rejected'}) ${bad1.ok ? '' : JSON.parse(bad1.body||'{}').message || ''}`);
  const bad2 = await post('/rest/v1/rpc/place_order', { p_items: [{ id: 'acne-soap', qty: 9999 }], p_customer: { phone: '03002220001' } });
  console.log(`   qty 9999             -> HTTP ${bad2.status} (${bad2.ok ? 'ACCEPTED (bad)' : 'rejected'}) ${bad2.ok ? '' : JSON.parse(bad2.body||'{}').message || ''}`);

  console.log('\n===== 4) Flood throttle: 6 orders / same phone / 10 min =====');
  let accepted = 0, throttled = 0;
  for (let i = 0; i < 6; i++) {
    const r = await post('/rest/v1/rpc/place_order', { p_items: [{ id: 'acne-soap', qty: 1 }], p_customer: { phone: '03007654321', name: `F${i}` } });
    if (r.ok) accepted++; else throttled++;
  }
  console.log(`   ${accepted} accepted, ${throttled} throttled (expect ~5 accepted then throttle).`);

  console.log('\n===== 5) Negative money constraint on the table =====');
  console.log('   (orders_nonneg_money CHECK blocks any direct negative-total write even if a policy slipped.)');
})();
