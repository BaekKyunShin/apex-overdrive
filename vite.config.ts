import { defineConfig } from 'vite';

// 포트를 고정해야 브라우저 저장소(localStorage)의 출처가 바뀌지 않는다.
export default defineConfig({
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
  // 의존성 사전 묶음 캐시를 프로젝트 안에 둔다(node_modules를 공유하는 다른 작업 공간과 섞이지 않게).
  cacheDir: '.vite-cache',
  // three 부가 모듈을 처음부터 한꺼번에 묶어 three가 두 벌 실리지 않게 한다.
  optimizeDeps: {
    include: [
      'three',
      'postprocessing',
      'n8ao',
      'three/addons/loaders/GLTFLoader.js',
      'three/addons/libs/meshopt_decoder.module.js',
      'three/addons/utils/BufferGeometryUtils.js',
      'three/addons/controls/OrbitControls.js',
      'three/addons/environments/RoomEnvironment.js',
    ],
  },
});
