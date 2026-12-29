import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests fake the home folder; this keeps them out of the real app data on Windows.
    env: { LOCALAPPDATA: "" },
    environment: "node",
    exclude: ["src/**/*.win32.test.ts"],
    include: ["src/**/*.test.ts"],
    setupFiles: ["./src/test-setup.ts"],
  },
});
