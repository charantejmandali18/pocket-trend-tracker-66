import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    proxy: {
      '/api/setu': {
        target: 'https://fiu-uat.setu.co',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/setu/, ''),
        // Just proxy the requests without injecting headers - auth is handled in the client
        configure: (proxy, options) => {
          proxy.on('proxyReq', (proxyReq, req, res) => {
            console.log('Proxying FIU request to:', proxyReq.path);
          });
        },
      },
      '/api/auth': {
        target: 'https://orgservice-prod.setu.co/v1',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/auth/, ''),
        configure: (proxy, options) => {
          proxy.on('proxyReq', (proxyReq, req, res) => {
            console.log('Proxying auth request to:', proxyReq.path);
          });
        },
      },
    },
  },
  plugins: [
    react(),
    mode === 'development' &&
    componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
