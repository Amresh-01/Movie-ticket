import assert from 'node:assert/strict';
import test from 'node:test';
import { apiRequest } from '../src/api/client.ts';

Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null } });

for (const status of [401, 403, 404, 409, 410, 429, 500]) {
  test('preserves HTTP ' + status + ' and the API error', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => Response.json({
      success: false, error: { code: 'TEST_ERROR', message: 'Server message' },
    }, { status }));
    const result = await apiRequest('/test');
    assert.equal(result.status, status);
    assert.equal(result.error.code, 'TEST_ERROR');
    assert.equal(result.error.message, 'Server message');
  });
}
test('keeps proxy errors distinct from network failures', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('Gateway error', { status: 502 }));
  assert.equal((await apiRequest('/test')).status, 502);
  fetch.mock.mockImplementation(async () => { throw new TypeError('failed'); });
  assert.equal((await apiRequest('/test')).error.code, 'NETWORK_ERROR');
});
test('distinguishes malformed success from a successful empty list', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('invalid JSON'));
  assert.equal((await apiRequest('/test')).error.code, 'INVALID_RESPONSE');
  fetch.mock.mockImplementation(async () => Response.json({ success: true, data: { movies: [] } }));
  assert.deepEqual((await apiRequest('/test')).data, { movies: [] });
});
