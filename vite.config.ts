import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

function cleanApiKey(raw: string): string {
  if (!raw) return '';
  const match = raw.match(/apiKey:\s*["']([^"']+)["']/);
  if (match && match[1]) {
    return match[1].trim();
  }
  const keyMatch = raw.match(/AIzaSy[A-Za-z0-9_-]{33}/);
  if (keyMatch) {
    return keyMatch[0].trim();
  }
  return raw.replace(/^["']|["']$/g, '').trim();
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  
  const rawFirebaseKey = env.VITE_FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '';
  const cleanedFirebaseKey = cleanApiKey(rawFirebaseKey);

  console.log("[DIAGNOSTIC] Matching env keys in process.env:", 
    Object.keys(process.env).filter(k => k.includes("FIREBASE") || k.includes("KEY") || k.includes("API"))
  );
  console.log("[DIAGNOSTIC] Matching env keys in loadEnv:", 
    Object.keys(env).filter(k => k.includes("FIREBASE") || k.includes("KEY") || k.includes("API"))
  );
  console.log("[DIAGNOSTIC] FIREBASE_API_KEY value present?", !!process.env.FIREBASE_API_KEY || !!env.FIREBASE_API_KEY);
  console.log("[DIAGNOSTIC] VITE_FIREBASE_API_KEY value present?", !!process.env.VITE_FIREBASE_API_KEY || !!env.VITE_FIREBASE_API_KEY);
  console.log("[DIAGNOSTIC] VITE_FIREBASE_API_KEY raw value:", rawFirebaseKey);
  console.log("[DIAGNOSTIC] VITE_FIREBASE_API_KEY cleaned value:", cleanedFirebaseKey);

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    define: {
      'import.meta.env.VITE_FIREBASE_API_KEY': JSON.stringify(cleanedFirebaseKey),
      'import.meta.env.VITE_GEMINI_API_KEY': JSON.stringify((env.VITE_GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').replace(/^["']|["']$/g, '').trim()),
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
