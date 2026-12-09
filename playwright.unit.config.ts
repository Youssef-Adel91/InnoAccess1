import { defineConfig } from '@playwright/test';

// Server-free tests (role rules, static access check). Run: npm run test:unit
export default defineConfig({
    testDir: './tests/unit',
    reporter: 'list',
});
