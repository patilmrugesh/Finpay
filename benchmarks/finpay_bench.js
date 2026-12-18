import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const users = JSON.parse(open('./users.json'));
const BASE = __ENV.BASE_URL || 'http://localhost:8083';
const SCENARIO = __ENV.SCENARIO || 'balance_reads';
const VUS = parseInt(__ENV.VUS || '25', 10);
const RUN_ID = __ENV.RUN_ID || String(Date.now());

export const status2xx = new Counter('status_2xx');
export const status409 = new Counter('status_409');
export const status429 = new Counter('status_429');
export const status5xx = new Counter('status_5xx');

export const options = {
  stages: [
    { duration: '5s', target: VUS },   // warm-up
    { duration: '20s', target: VUS },  // sustained load
    { duration: '3s', target: 0 },     // cooldown
  ],
  thresholds: {
    http_req_failed: ['rate<0.50'],
  },
};

function recordStatus(res) {
  if (res.status >= 200 && res.status < 300) status2xx.add(1);
  else if (res.status === 409) status409.add(1);
  else if (res.status === 429) status429.add(1);
  else if (res.status >= 500) status5xx.add(1);
}

export default function () {
  const idx = (__VU - 1) % users.length;
  const user = users[idx];
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${user.token}`,
  };

  let res;
  if (SCENARIO === 'balance_reads') {
    res = http.get(`${BASE}/api/wallet/${user.userId}/balance`, { headers });
  } else if (SCENARIO === 'paged_history') {
    res = http.get(`${BASE}/api/wallet/${user.userId}/transactions/paged?page=0&size=20`, { headers });
  } else if (SCENARIO === 'p2p_transfers') {
    const peer = users[(idx + 1) % users.length];
    const ref = `k6-xfer-${RUN_ID}-${__VU}-${__ITER}`;
    res = http.post(
      `${BASE}/api/wallet/${user.userId}/transfer`,
      JSON.stringify({ recipientUserId: peer.userId, amount: 1.00, description: 'k6', referenceId: ref }),
      { headers }
    );
  } else if (SCENARIO === 'deposits_withdrawals') {
    const ref = `k6-wd-${RUN_ID}-${__VU}-${__ITER}`;
    res = http.post(
      `${BASE}/api/wallet/${user.userId}/withdraw`,
      JSON.stringify({ amount: 1.00, description: 'k6-wd', referenceId: ref }),
      { headers }
    );
  } else if (SCENARIO === 'mixed_rw') {
    if (__ITER % 5 === 0) {
      const peer = users[(idx + 1) % users.length];
      res = http.post(
        `${BASE}/api/wallet/${user.userId}/transfer`,
        JSON.stringify({ recipientUserId: peer.userId, amount: 1.00, description: 'k6-mix', referenceId: `k6-mix-${RUN_ID}-${__VU}-${__ITER}` }),
        { headers }
      );
    } else {
      res = http.get(`${BASE}/api/wallet/${user.userId}/balance`, { headers });
    }
  } else if (SCENARIO === 'payment_idempotency') {
    const key = `k6-idem-${RUN_ID}-${idx}-${Math.floor(__ITER / 2)}`;
    res = http.post(
      `${BASE}/api/payments/charge`,
      JSON.stringify({ amount: 10.00, currency: 'INR', paymentMethod: 'UPI' }),
      { headers: { ...headers, 'Idempotency-Key': key } }
    );
  }

  recordStatus(res);
  check(res, { 'expected status': (r) => r.status < 500 });
}
