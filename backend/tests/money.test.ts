import { describe, expect, it } from 'vitest';
import { createShowSchema } from '../src/validators';
const show = {
  screenId: '11111111-1111-4111-8111-111111111111',
  movieId: '22222222-2222-4222-8222-222222222222',
  startTime: '2030-03-01T10:00:00Z',
};
describe('show price contract', () => {
  it.each([0.001, '1.234', '1e3', 100000000, 0, -1])('rejects %s', price => {
    expect(createShowSchema.safeParse({ ...show, price }).success).toBe(false);
  });
  it.each([0.1, '0.10', '99999999.99'])('accepts %s', price => {
    expect(createShowSchema.safeParse({ ...show, price }).success).toBe(true);
  });
});
