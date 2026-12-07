import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { COOKIE_NAME, REDIS_PREFIX, TOKEN_TTL_SECONDS } from "@/lib/constants";
import { env } from "@/lib/env";
import { redis } from "@/lib/redis";

export interface SessionData {
	sessionId: string;
	userId: string;
	email: string;
	name: string;
}

export async function createSession(
	c: Context,
	user: { id: string; email: string; name: string },
): Promise<string> {
	const sessionId = crypto.randomUUID();
	const payload: SessionData = {
		sessionId,
		userId: user.id,
		email: user.email,
		name: user.name,
	};

	await Promise.all([
		redis.set(
			`${REDIS_PREFIX.SESSION}${sessionId}`,
			JSON.stringify(payload),
			"EX",
			TOKEN_TTL_SECONDS.SESSION,
		),
		redis.sadd(`${REDIS_PREFIX.USER_SESSIONS}${user.id}`, sessionId),
	]);

	setCookie(c, COOKIE_NAME.SESSION, sessionId, {
		httpOnly: true,
		secure: env.NODE_ENV === "production",
		sameSite: "Lax",
		path: "/",
		maxAge: TOKEN_TTL_SECONDS.SESSION,
	});

	return sessionId;
}

export async function getSession(c: Context): Promise<SessionData | null> {
	const sessionId = getCookie(c, COOKIE_NAME.SESSION);
	if (!sessionId) return null;

	const raw = await redis.get(`${REDIS_PREFIX.SESSION}${sessionId}`);
	if (!raw) return null;

	return JSON.parse(raw) as SessionData;
}

export async function revokeSession(c: Context): Promise<void> {
	const sessionId = getCookie(c, COOKIE_NAME.SESSION);
	if (sessionId) {
		await redis.del(`${REDIS_PREFIX.SESSION}${sessionId}`);
	}
	setCookie(c, COOKIE_NAME.SESSION, "", { path: "/", maxAge: 0 });
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
	const setKey = `${REDIS_PREFIX.USER_SESSIONS}${userId}`;
	const sessionIds = await redis.smembers(setKey);
	if (sessionIds.length > 0) {
		await redis.del(
			...sessionIds.map((id) => `${REDIS_PREFIX.SESSION}${id}`),
			setKey,
		);
	}
}
