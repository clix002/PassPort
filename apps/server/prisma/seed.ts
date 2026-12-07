import { DEFAULT_SCOPES, GRANT_TYPE } from "@/lib/constants";
import { prisma } from "@/lib/prisma";

async function seed() {
	console.log("Seeding PassPort roles, admin user, and OAuth clients...");

	const adminRole = await prisma.role.upsert({
		where: { name: "admin" },
		update: {},
		create: {
			name: "admin",
			permissions: [
				"admin:write",
				"boards:read",
				"boards:write",
				"threads:write",
				"incidents:write",
				"incidents:delete",
			],
		},
	});

	const userRole = await prisma.role.upsert({
		where: { name: "user" },
		update: {},
		create: {
			name: "user",
			permissions: ["boards:read", "threads:write"],
		},
	});

	const adminPasswordHash = await Bun.password.hash("admin123456");
	const adminUser = await prisma.user.upsert({
		where: { email: "admin@passport.local" },
		update: {},
		create: {
			email: "admin@passport.local",
			passwordHash: adminPasswordHash,
			name: "PassPort Admin",
			emailVerified: true,
		},
	});

	await prisma.userRole.upsert({
		where: {
			userId_roleId: { userId: adminUser.id, roleId: adminRole.id },
		},
		update: {},
		create: { userId: adminUser.id, roleId: adminRole.id },
	});

	const secretHash = await Bun.password.hash("client-secret-dev");
	const clients = [
		{
			id: "scrumboard",
			name: "ScrumBoard",
			redirectUris: ["http://localhost:3000/callback"],
		},
		{
			id: "threadslite",
			name: "ThreadsLite",
			redirectUris: ["http://localhost:5173/callback"],
		},
		{
			id: "devpulse",
			name: "DevPulse",
			redirectUris: ["http://localhost:5174/callback"],
		},
	];

	for (const client of clients) {
		await prisma.oAuthClient.upsert({
			where: { id: client.id },
			update: {},
			create: {
				id: client.id,
				secretHash,
				name: client.name,
				redirectUris: client.redirectUris,
				grantTypes: [
					GRANT_TYPE.AUTHORIZATION_CODE,
					GRANT_TYPE.REFRESH_TOKEN,
					GRANT_TYPE.CLIENT_CREDENTIALS,
				],
				scopes: [...DEFAULT_SCOPES],
			},
		});
	}

	console.log(
		`Seed complete! Roles: ${adminRole.name}, ${userRole.name} | Admin: admin@passport.local (admin123456) | Clients: scrumboard, threadslite, devpulse`,
	);
	await prisma.$disconnect();
}

seed().catch((err) => {
	console.error("Seed failed:", err);
	process.exit(1);
});
