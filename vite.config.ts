import { defineConfig, Plugin } from "vite";
import { resolve } from "path";
import { copyFileSync } from "fs";

// pdfjs runs its parser in a worker; ship the worker file next to the component
// so `new URL("pdf.worker.min.mjs", import.meta.url)` resolves on customer pages.
function copyPdfWorker(): Plugin {
	return {
		name: "copy-pdf-worker",
		apply: "build",
		closeBundle() {
			copyFileSync(
				resolve(__dirname, "node_modules/pdfjs-dist/build/pdf.worker.min.mjs"),
				resolve(__dirname, "dist/pdf.worker.min.mjs")
			);
		},
	};
}

export default defineConfig({
	plugins: [copyPdfWorker()],
	build: {
		sourcemap: false,
		lib: {
			entry: resolve(__dirname, "src/s1seven-verification/s1seven-verification.component.ts"),
			name: "S1SevenVerify",
			fileName: () => `s1seven-verification.component.js`,
			formats: ["es"],
		},
		rollupOptions: {
			output: {
				// stable, un-hashed name for the lazily loaded pdfjs chunk
				chunkFileNames: "[name].js",
			},
		},
	},
});
