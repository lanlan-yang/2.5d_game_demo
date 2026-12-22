import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

/** 三个页面各有独立入口：旧的溪边小景 index.html、俯视小镇 town.html 与体素小件对比 props.html。 */
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL("./index.html", import.meta.url)),
        town: fileURLToPath(new URL("./town.html", import.meta.url)),
        props: fileURLToPath(new URL("./props.html", import.meta.url)),
      },
    },
  },
});
