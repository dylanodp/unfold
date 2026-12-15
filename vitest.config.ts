import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["packages/app/src/**/*.test.{ts,tsx}"] } });
