import { defineConfig, env } from "prisma/config";

try {
	process.loadEnvFile();
} catch {
	// Environment variables may already be provided by the runtime
}

export default defineConfig({
	schema: "prisma/schema.prisma",
	migrations: {
		path: "prisma/migrations",
		seed: "bun run prisma/seed.ts",
	},
	datasource: {
		url: env("DATABASE_URL"),
	},
});
