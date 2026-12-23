import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const API_URL = process.env.API_URL ?? 'http://127.0.0.1:3002';

export default defineConfig({
	plugins: [react()],
	server: {
		proxy: {
			'/api': { target: API_URL, rewrite: (path) => path.replace(/^\/api/, '') },
		},
	},
});
