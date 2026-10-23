import { defineConfig } from 'vite';

// 포트를 고정해야 브라우저 저장소(localStorage)의 출처가 바뀌지 않는다.
export default defineConfig({
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
});
