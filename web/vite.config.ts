import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    preserveSymlinks: true,
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      // Follows the API's PORT so `PORT=9000 npm run dev` keeps both halves in step.
      "/api": `http://127.0.0.1:${process.env.PORT ?? 8797}`,
    },
  },
});

