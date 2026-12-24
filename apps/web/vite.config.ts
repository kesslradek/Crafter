import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The client is served to this machine only: both servers bind to the loopback address.
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
