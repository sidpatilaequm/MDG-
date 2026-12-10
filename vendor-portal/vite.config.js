import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// WorkFlow (routers/workflows.py, requests.py, vendors.py, vendor_materials.py, vendor_asns.py,
// vendor_pr.py, reports.py, ...) is one FastAPI app serving every /api/workflows, /api/requests,
// /api/stages, /api/vendor*, /api/materials and /api/locations route below — not a separate
// service. Its port differs per environment (8000 locally, 8001 on the production host), so it's
// read from WORKFLOW_PORT rather than hardcoded — hardcoding it once already broke the other
// environment when "fixed" for just one.
const WORKFLOW_TARGET = `http://localhost:${process.env.WORKFLOW_PORT || 8000}`

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // nginx doesn't know .mjs and sends it as a download, which stops the PDF viewer's worker. As .js it works.
        assetFileNames: (info) => `assets/[name]-[hash]${(info.names?.[0] || info.name || '').endsWith('.mjs') ? '.js' : '[extname]'}`,
      },
    },
  },
  server: {
    port: 5173,
    allowedHosts: true,
    hmr: {
      overlay: false
    },
    proxy: {

      '/api/auth/login': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/auth\/login\/?/, '/api/users/login')
      },
      '/vendor/register-request/': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/workflows': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/users': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/dashboard': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/reports': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/locations': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/locations/, '/api/locations/')
      },
      '/api/materials': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/material-hierarchies': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/transport': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/skus': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/mdg-history': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/customer-apply': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/customer-master': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/bom': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/employee/quote-comparison': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/employee/award-quote': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/employee': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/vendors': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '^/api/vendor/asns': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/vendor/create-pr-options': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/vendor/selection-list': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '^/api/vendor/purchase-orders/\\d+/?$': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '^/api/vendor/purchase-requisitions/[^/]+/create-rfq/?$': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/vendor/purchase-requisitions': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/vendor/quotations': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/vendor/material-list': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/purchase-orders': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/purchase-requisitions': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/vendor/gate-entry': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/vendor/all': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/vendor': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/stages': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/auth/me': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/messages': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/requests': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      // Admin CRUD only — WorkFlow already has real per-user auth, so this goes
      // straight there (unlike /api/questionnaire, which proxies through
      // backend_java because Form Studio has no auth of its own).
      '/api/email-templates': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
      },
      '/api/extract-invoice': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/extract-invoice/, '/extract-invoice')
      },
      '/api/budget': {
        target: WORKFLOW_TARGET,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/budget/, '/api')
      },
      '/api/department-status': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api/organization': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      // backend_java itself (never Form Studio directly — see QuestionnaireProxyController).
      '/api/questionnaire': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      '/plms/api': {
        target: 'http://127.0.0.1:8001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/plms\/api/, '/api'),
      },
      '/plms': {
        target: process.env.PLMS_TARGET || 'http://localhost:5173',
        changeOrigin: true,
      }
    }
  }
})
