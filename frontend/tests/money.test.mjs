import assert from 'node:assert/strict';
import test from 'node:test';
import { seatSubtotal } from '../src/utils/money.ts';

test('formats fixed-scale API prices in integer paise', () => {
  assert.equal(seatSubtotal('0.10', 3), '0.30');
  assert.equal(seatSubtotal('99999999.99', 6), '599999999.94');
  assert.equal(seatSubtotal('12.50', 0), '0.00');
});
