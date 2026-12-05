import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import { SharedArray } from 'k6/data';
import { scenario } from 'k6/execution';

const fixture = new SharedArray('flash sale fixture', () => [JSON.parse(open(__ENV.FIXTURE_FILE))])[0];
const api = __ENV.API_URL || 'http://127.0.0.1:5000/api';
const holds = new Counter('holds_created');
const conflicts = new Counter('hold_conflicts');
const payments = new Counter('payments_confirmed');

export const options = {
  scenarios: { flash_sale: {
    executor: 'constant-arrival-rate', rate: 500, timeUnit: '5s', duration: '5s',
    preAllocatedVUs: 500, maxVUs: 500, gracefulStop: '20s',
  } },
  summaryTrendStats: ['count', 'p(50)', 'p(95)', 'max'],
  thresholds: {
    iterations: ['count==500'],
    checks: ['rate==1'], holds_created: ['count==80'], hold_conflicts: ['count==420'],
    payments_confirmed: ['count==80'],
    'http_req_duration{operation:hold}': ['p(95)>=0'],
    'http_req_duration{operation:pay}': ['p(95)>=0'],
  },
};

export default function () {
  const i = scenario.iterationInTest;
  const delay = (scenario.startTime + i * 10 - Date.now()) / 1000;
  if (delay > 0) sleep(delay);
  const headers = { Authorization: 'Bearer ' + fixture.tokens[i], 'Content-Type': 'application/json' };
  const hold = http.post(api + '/shows/' + fixture.showId + '/hold',
    JSON.stringify({ seatIds: [fixture.seats[i % fixture.seats.length]] }),
    { headers, tags: { operation: 'hold', name: 'hold' }, responseCallback: http.expectedStatuses(201, 409) });
  check(hold, { 'hold is created or contested': r => r.status === 201 || r.status === 409 });
  if (hold.status === 409) { conflicts.add(1); return; }
  if (hold.status !== 201) return;
  holds.add(1);
  const id = hold.json('data.bookingId');
  if (!check(id, { 'hold returned booking ID': value => typeof value === 'string' })) return;
  const pay = http.post(api + '/bookings/' + id + '/pay', JSON.stringify({ status: 'SUCCESS' }),
    { headers: { ...headers, 'Idempotency-Key': 'flash-' + i }, tags: { operation: 'pay', name: 'pay' } });
  if (check(pay, { 'payment confirmed': r => r.status === 200 && r.json('data.status') === 'CONFIRMED' })) payments.add(1);
}
