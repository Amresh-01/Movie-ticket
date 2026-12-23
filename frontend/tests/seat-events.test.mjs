import assert from 'node:assert/strict';
import test from 'node:test';
import { watchSeats } from '../src/utils/seatEvents.ts';

function fixture(t, supported = true) {
  const streams = [];
  let refreshes = 0;
  let now = 100000;
  let tick;
  const doc = new EventTarget();
  doc.hidden = false;
  class Stream {
    constructor(url) {
      assert.equal(url, '/stream');
      streams.push(this);
    }
    close() { this.closed = true; }
    emit(data) { this.onmessage({data}); }
  }
  t.mock.method(Date, 'now', () => now);
  globalThis.document = doc;
  globalThis.window = {
    EventSource: supported ? Stream : undefined,
    setInterval(fn, ms) { assert.equal(ms, 3000); tick = fn; return 1; },
    clearInterval() { tick = undefined; },
  };
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const stop = watchSeats('/stream', () => refreshes++);
  return {
    stop, streams, count: () => refreshes,
    advance(seconds) { for (let i = 0; i < seconds; i += 3) { now += 3000; tick?.(); } },
    hide(hidden) { doc.hidden = hidden; doc.dispatchEvent(new Event('visibilitychange')); },
  };
}

test('ready and change refresh, ping suppresses polling, reconnect resyncs', t => {
  const f = fixture(t);
  const [first] = f.streams;
  first.emit('ready');
  f.advance(12);
  first.emit('ping');
  f.advance(9);
  assert.equal(f.count(), 1);
  first.emit('changed');
  assert.equal(f.count(), 2);
  first.onerror();
  assert.ok(first.closed);
  first.emit('changed');
  assert.equal(f.count(), 3);
  f.advance(9);
  assert.equal(f.count(), 6);
  f.streams[1].emit('ready');
  f.advance(6);
  assert.equal(f.count(), 7);
  f.stop();
  assert.ok(f.streams[1].closed);
  f.advance(30);
  f.hide(false);
  assert.equal(f.count(), 7);
});

test('silent streams fall back, hidden tabs pause and resume with a new stream', t => {
  const f = fixture(t);
  f.streams[0].emit('ready');
  f.advance(21);
  assert.ok(f.streams[0].closed);
  assert.equal(f.count(), 2);
  f.hide(true);
  f.advance(60);
  assert.equal(f.count(), 2);
  f.hide(false);
  assert.equal(f.count(), 3);
  assert.equal(f.streams.length, 2);
  f.stop();
});

test('without EventSource visible tabs poll every three seconds', t => {
  const f = fixture(t, false);
  f.advance(9);
  assert.equal(f.count(), 3);
  f.stop();
});
