import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The Crafter server's port, as the server reads it (apps/server/src/config.ts has the default).
const serverPort = Number(process.env['CRAFTER_SERVER_PORT'] ?? 4310);
// This server's own port: Vite's default unless the browser tests choose another.
const webPort = Number(process.env['CRAFTER_WEB_PORT'] ?? 5173);

// The client is served to this machine only: both servers bind to the loopback address, and
// `/api` is passed to the Crafter server, also on the loopback address.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: webPort,
    strictPort: true,
    proxy: { '/api': { target: `http://127.0.0.1:${serverPort}`, changeOrigin: false } },
  },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
