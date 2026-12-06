import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [react()],
  // Читаем единый .env из корня монорепозитория d:\Redev\InRoomAI
  envDir: path.resolve(__dirname, '../..'),
  server: {
    port: 5173,
  },
});
