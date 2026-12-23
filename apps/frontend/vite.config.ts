import path from 'node:path';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: false,
      routesDirectory: './src/applications/admin/routes',
      generatedRouteTree: './src/applications/admin/routeTree.gen.ts',
      routeFileIgnorePattern: 'AdminRouteGuard\\.tsx',
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    entries: ['index.html', 'src/pages/**/*.tsx'],
    holdUntilCrawlEnd: true,
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'vaul',
    ],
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
          if (id.includes('/elkjs/')) return 'vendor-elk';
          if (id.includes('/@xyflow/')) return 'vendor-flow';
          if (id.includes('/@codemirror/') || id.includes('/@lezer/')) return 'vendor-codemirror';
          if (id.includes('/mermaid/')) return 'vendor-mermaid';
          if (id.includes('/shiki/')) return 'vendor-shiki';
          if (id.includes('/katex/')) return 'vendor-katex';
          if (id.includes('/@assistant-ui/') || id.includes('/streamdown/')) {
            return 'vendor-ai-markdown';
          }
          if (id.includes('/@tanstack/')) return 'vendor-tanstack';
          if (id.includes('/@radix-ui/')) return 'vendor-radix';
          if (id.includes('/motion/') || id.includes('/framer-motion/')) return 'vendor-motion';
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
      // 默认代理到本地 3100；隔离验收环境可通过 VITE_API_PROXY_TARGET 指向独立后端端口
      '/api': process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3100',
    },
  },
});
