import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      JWT_SECRET: 'test-only-signing-key',
      DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://test:test@127.0.0.1:1/test',
      CORS_ALLOWED_ORIGINS: 'http://localhost:5173',
      TRUST_PROXY_HOPS: '0',
    },
  },
});
