import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/src/components/composite/')) return 'ui-composite';
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/xlsx/')) return 'vendor-xlsx';
          if (id.includes('/pdfjs-dist/')) return 'vendor-pdf';
          if (id.includes('/@xyflow/') || id.includes('/elkjs/')) return 'vendor-flow';
          if (id.includes('/@codemirror/') || id.includes('/@lezer/')) return 'vendor-codemirror';
          if (
            id.includes('/@assistant-ui/') ||
            id.includes('/streamdown/') ||
            id.includes('/shiki/') ||
            id.includes('/mermaid/') ||
            id.includes('/katex/')
          ) {
            return 'vendor-ai-markdown';
          }
          if (id.includes('/@tanstack/')) return 'vendor-tanstack';
          if (id.includes('/@radix-ui/')) return 'vendor-radix';
          if (id.includes('/lucide-react/')) return 'vendor-icons';
          if (
            id.includes('/react-dom/') ||
            id.includes('/react-router') ||
            id.includes('/node_modules/react/') ||
            id.includes('/scheduler/')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3100',
    },
  },
});
