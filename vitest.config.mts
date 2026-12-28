import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The members' phones are in Swedish time and CI is in UTC, which has no clock changes.
process.env.TZ = 'Europe/Stockholm';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
});
