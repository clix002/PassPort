import path from "node:path";
import { defineConfig } from "vitest/config";

try {
	process.loadEnvFile();
} catch {}

export default defineConfig({
	test: {
		globals: true,
		root: "./",
		include: ["src/**/*.spec.ts"],
	},
	resolve: {
		alias: {
			"@": path.resolve(import.meta.dirname, "./src"),
		},
	},
});
