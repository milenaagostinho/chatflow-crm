import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, "..", "");
    const api = `http://localhost:${env.PORT || 3001}`;

    return {
        plugins: [react(), tailwindcss()],
        server: {
            port: 5173,
            proxy: {
                "/api": api,
                "/webhooks": api,
                "/socket.io": { target: api, ws: true },
            },
        },
    };
});
