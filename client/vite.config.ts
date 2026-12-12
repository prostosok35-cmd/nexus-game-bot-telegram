import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Сборка идёт прямо в public/: воркер отдаёт статику из public/ (ASSETS-first),
// public/art не трогаем. styles.css — общий файл в корне public/.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../public", emptyOutDir: false, assetsDir: "assets" },
  server: { proxy: { "/api": "http://127.0.0.1:8787" } },
});
