import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { verifyJwt } from "@/lib/jwks";

export function requirePermissions(...required: string[]) {
	return createMiddleware(async (c, next) => {
		const auth = c.req.header("Authorization");
		if (!auth?.startsWith("Bearer ")) {
			throw new HTTPException(401, { message: "Missing bearer token" });
		}

		const { payload } = await verifyJwt(auth.slice(7));
		const permissions = Array.isArray(payload.permissions)
			? (payload.permissions as string[])
			: [];

		const hasAll = required.every((perm) => permissions.includes(perm));
		if (!hasAll) {
			throw new HTTPException(403, { message: "Insufficient permissions" });
		}

		await next();
	});
}
