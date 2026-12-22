import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/** 两个页面各有独立入口：旧的溪边小景 index.html 与新的俯视小镇 town.html。 */
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL("./index.html", import.meta.url)),
        town: fileURLToPath(new URL("./town.html", import.meta.url)),
      },
    },
  },
});
