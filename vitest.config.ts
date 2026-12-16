import { fileURLToPath } from "url";
import { defineConfig } from "vitest/config";

const raycastApiStubPath = fileURLToPath(new URL("./src/test-support/raycastApi.ts", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  plugins: [
    {
      name: "raycast-test-runtime",
      resolveId(id) {
        if (id === "@raycast/api") return raycastApiStubPath;
      },
    },
  ],
});
