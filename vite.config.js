import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const API = "http://localhost:4001";

// اختبارات .test.js تعمل في Node مباشرة ما عدا ما يلمس DOM/التخزين. إنشاء
// jsdom لكل ملف كان يستهلك معظم زمن المجموعة بلا حاجة لاختبارات الخادم.
const DOM_TESTS = [
  "tests/**/*.test.jsx",
  "tests/{buildStamp,consentWithdrawal,errorReporter,jsonSafety,privacy-rights,theme,wakeUp}.test.js",
];

// الافتراضي 5s كان يُفشل على جهاز مشغول بالمهلة لا بخطأ حقيقي (تركيب التطبيق،
// أول import للخادم). نرفع السقف فقط ولا نُلغي أي تحقق.
const shared = { restoreMocks: true, testTimeout: 20000, hookTimeout: 60000 };

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: API, changeOrigin: true },
      "/files": { target: API, changeOrigin: true },
      // روابط الرفع العامة: بلا هذا كانت /u/<id> تعرض صفحة الموقع في التطوير
      "^/u/": { target: API, changeOrigin: true },
    },
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 600,
    // فصل مكتبات الواجهة الثابتة لتُخزَّن منفصلة وتتحمّل بالتوازي.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (/framer-motion|motion-(dom|utils)/.test(id)) return "motion";
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return "react";
        },
      },
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { ...shared, name: "server", environment: "node", include: ["tests/**/*.test.js"], exclude: DOM_TESTS },
      },
      {
        extends: true,
        // vmThreads ينشئ jsdom مرة لكل عامل بدل مرة لكل ملف، مع بقاء العزل بينها.
        test: { ...shared, name: "ui", environment: "jsdom", include: DOM_TESTS, pool: "vmThreads" },
      },
    ],
  },
});
