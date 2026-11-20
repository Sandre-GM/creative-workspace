import { defineConfig } from "vite";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwind()],
  clearScreen: false,
  server: {
    watch: {
      // Tauri watches the native project. Vite only needs the frontend.
      ignored: /(?:^|[\\/])src-tauri(?:[\\/]|$)/,
    },
  },
});
