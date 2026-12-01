import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The Cloudflare plugin runs the Worker and the room Durable Objects inside
// workerd during `vite dev`, so the SPA and its sockets share one origin.
export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare()],
});
