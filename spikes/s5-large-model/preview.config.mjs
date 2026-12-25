// Spike S5: `vite preview` of a production build of apps/web, with /api passed to the spike's
// server, so page timings can be read without React's development build. Used by servers.sh.
export default {
  preview: {
    host: '127.0.0.1',
    port: 47512,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:47510', changeOrigin: false } },
  },
};
