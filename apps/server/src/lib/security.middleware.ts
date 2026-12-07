import { getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { COOKIE_NAME, REDIS_PREFIX } from "@/lib/constants";
import { env } from "@/lib/env";
import { redis } from "@/lib/redis";

export function rateLimit(options: {
	keyPrefix: string;
	maxRequests: number;
	windowSeconds: number;
}) {
	return createMiddleware(async (c, next) => {
		const ip = c.req.header("x-forwarded-for") ?? "local";
		const key = `${REDIS_PREFIX.RATE_LIMIT}${options.keyPrefix}:${ip}`;

		const count = await redis.incr(key);
		if (count === 1) {
			await redis.expire(key, options.windowSeconds);
		}

		if (count > options.maxRequests) {
			throw new HTTPException(429, {
				message: "Too many requests. Please try again later.",
			});
		}

		await next();
	});
}

export function issueCsrfToken(c: Parameters<typeof setCookie>[0]): string {
	const existing = getCookie(c, COOKIE_NAME.CSRF);
	if (existing) return existing;

	const token = crypto.randomUUID();
	setCookie(c, COOKIE_NAME.CSRF, token, {
		httpOnly: false,
		secure: env.NODE_ENV === "production",
		sameSite: "Lax",
		path: "/",
	});
	return token;
}

export const verifyCsrf = createMiddleware(async (c, next) => {
	const cookieToken = getCookie(c, COOKIE_NAME.CSRF);
	const headerOrBodyToken =
		c.req.header("x-csrf-token") ??
		(await c.req
			.parseBody()
			.then((b) => (typeof b._csrf === "string" ? b._csrf : undefined))
			.catch(() => undefined));

	if (!cookieToken || !headerOrBodyToken || cookieToken !== headerOrBodyToken) {
		throw new HTTPException(403, { message: "Invalid CSRF token" });
	}

	await next();
});
