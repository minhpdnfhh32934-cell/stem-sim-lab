import { defineConfig } from 'vitest/config';
import base from './vite.config.ts';

export default defineConfig({
  resolve: base.resolve,
  define: base.define,
  test: {
    include: ['tests/gestures/*.gestures.ts'],
    environment: 'node',
    silent: false,
    testTimeout: 14_400_000,
  },
});
