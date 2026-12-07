import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { DEFAULT_SCOPES, GRANT_TYPE } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import { requirePermissions } from "@/modules/admin/rbac.middleware";

const createClientSchema = z.object({
	id: z.string().trim().min(2),
	secret: z.string().min(8),
	name: z.string().trim().min(2),
	redirectUris: z.array(z.url()).min(1),
	grantTypes: z
		.array(
			z.enum([
				GRANT_TYPE.AUTHORIZATION_CODE,
				GRANT_TYPE.REFRESH_TOKEN,
				GRANT_TYPE.CLIENT_CREDENTIALS,
			]),
		)
		.default([GRANT_TYPE.AUTHORIZATION_CODE, GRANT_TYPE.REFRESH_TOKEN]),
	scopes: z.array(z.string()).default([...DEFAULT_SCOPES]),
});

const createRoleSchema = z.object({
	name: z.string().trim().min(2),
	permissions: z.array(z.string().min(1)).min(1),
});

const assignRoleSchema = z.object({
	roleId: z.uuid(),
});

export function createAdminRoutes() {
	const app = new Hono();

	app.use("/*", requirePermissions("admin:write"));

	app.post("/clients", zValidator("json", createClientSchema), async (c) => {
		const body = c.req.valid("json");
		const secretHash = await Bun.password.hash(body.secret);
		const client = await prisma.oAuthClient.create({
			data: {
				id: body.id,
				secretHash,
				name: body.name,
				redirectUris: body.redirectUris,
				grantTypes: body.grantTypes,
				scopes: body.scopes,
			},
			select: {
				id: true,
				name: true,
				redirectUris: true,
				grantTypes: true,
				scopes: true,
			},
		});
		return c.json({ client }, 201);
	});

	app.get("/clients", async (c) => {
		const clients = await prisma.oAuthClient.findMany({
			select: {
				id: true,
				name: true,
				redirectUris: true,
				grantTypes: true,
				scopes: true,
				createdAt: true,
			},
		});
		return c.json({ clients });
	});

	app.post("/roles", zValidator("json", createRoleSchema), async (c) => {
		const body = c.req.valid("json");
		const role = await prisma.role.create({ data: body });
		return c.json({ role }, 201);
	});

	app.post(
		"/users/:id/roles",
		zValidator("json", assignRoleSchema),
		async (c) => {
			const userId = c.req.param("id");
			const { roleId } = c.req.valid("json");
			const userRole = await prisma.userRole.create({
				data: { userId, roleId },
			});
			return c.json({ userRole }, 201);
		},
	);

	return app;
}
