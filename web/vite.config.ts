import http from "node:http";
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
      "/api": {
        target: `http://127.0.0.1:${process.env.PORT ?? 8797}`,
        // Without an agent the proxy sends `Connection: close` and opens a socket per
        // request; on this Windows machine a burst of those gets ECONNRESET from the
        // API. Reusing keep-alive sockets avoids it.
        agent: new http.Agent({ keepAlive: true }),
      },
    },
  },
});

