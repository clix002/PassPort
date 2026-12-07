import { HTTPException } from "hono/http-exception";
import {
	REDIS_PREFIX,
	TOKEN_PURPOSE,
	TOKEN_TTL_SECONDS,
} from "@/lib/constants";
import { signJwt } from "@/lib/jwks";
import { verifyCodeChallenge } from "@/lib/pkce";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { getUserWithPermissions } from "@/modules/auth/auth.service";
import { revokeAllUserSessions } from "@/modules/auth/session.service";

interface StoredAuthCode {
	userId: string;
	clientId: string;
	redirectUri: string;
	scope: string;
	codeChallenge?: string;
	codeChallengeMethod?: string;
}

interface StoredRefreshToken {
	userId: string;
	clientId: string;
	scope: string;
	familyId: string;
}

export async function createAuthorizationCode(
	data: StoredAuthCode,
): Promise<string> {
	const code = crypto.randomUUID();
	await redis.set(
		`${REDIS_PREFIX.AUTH_CODE}${code}`,
		JSON.stringify(data),
		"EX",
		TOKEN_TTL_SECONDS.AUTH_CODE,
	);
	return code;
}

async function issueUserTokenSet(params: {
	userId: string;
	clientId: string;
	scope: string;
	familyId?: string;
}) {
	const user = await getUserWithPermissions(params.userId);
	if (!user) {
		throw new HTTPException(401, { message: "User not found" });
	}

	const familyId = params.familyId ?? crypto.randomUUID();
	const refreshToken = crypto.randomUUID();
	const refreshData: StoredRefreshToken = {
		userId: user.id,
		clientId: params.clientId,
		scope: params.scope,
		familyId,
	};

	const [accessToken, idToken] = await Promise.all([
		signJwt(
			{
				purpose: TOKEN_PURPOSE.ACCESS,
				scope: params.scope,
				roles: user.roles,
				permissions: user.permissions,
			},
			{
				subject: user.id,
				audience: params.clientId,
				expiresInSeconds: TOKEN_TTL_SECONDS.ACCESS,
			},
		),
		signJwt(
			{
				purpose: TOKEN_PURPOSE.ID,
				email: user.email,
				name: user.name,
				email_verified: user.emailVerified,
			},
			{
				subject: user.id,
				audience: params.clientId,
				expiresInSeconds: TOKEN_TTL_SECONDS.ACCESS,
			},
		),
		redis.set(
			`${REDIS_PREFIX.REFRESH}${refreshToken}`,
			JSON.stringify(refreshData),
			"EX",
			TOKEN_TTL_SECONDS.REFRESH,
		),
	]);

	return {
		access_token: accessToken,
		refresh_token: refreshToken,
		id_token: idToken,
		token_type: "Bearer",
		expires_in: TOKEN_TTL_SECONDS.ACCESS,
		scope: params.scope,
	};
}

export async function exchangeAuthorizationCode(input: {
	code: string;
	clientId: string;
	redirectUri: string;
	codeVerifier?: string;
}) {
	const raw = await redis.getdel(`${REDIS_PREFIX.AUTH_CODE}${input.code}`);
	if (!raw) {
		throw new HTTPException(400, {
			message: "Invalid or expired authorization code",
		});
	}

	const stored = JSON.parse(raw) as StoredAuthCode;
	if (
		stored.clientId !== input.clientId ||
		stored.redirectUri !== input.redirectUri
	) {
		throw new HTTPException(400, {
			message: "Client ID or redirect URI mismatch",
		});
	}

	if (stored.codeChallenge) {
		const validPkce =
			Boolean(input.codeVerifier) &&
			verifyCodeChallenge(
				input.codeVerifier ?? "",
				stored.codeChallenge,
				stored.codeChallengeMethod ?? "S256",
			);
		if (!validPkce) {
			throw new HTTPException(400, { message: "Invalid PKCE code_verifier" });
		}
	}

	return issueUserTokenSet({
		userId: stored.userId,
		clientId: stored.clientId,
		scope: stored.scope,
	});
}

export async function rotateRefreshToken(input: {
	refreshToken: string;
	clientId: string;
}) {
	const usedKey = `${REDIS_PREFIX.REFRESH_FAMILY_USED}${input.refreshToken}`;
	const activeKey = `${REDIS_PREFIX.REFRESH}${input.refreshToken}`;

	const wasAlreadyRotated = await redis.get(usedKey);
	if (wasAlreadyRotated) {
		await revokeAllUserSessions(wasAlreadyRotated);
		throw new HTTPException(401, {
			message: "Token reused - all sessions revoked",
		});
	}

	const raw = await redis.getdel(activeKey);
	if (!raw) {
		throw new HTTPException(401, {
			message: "Invalid or expired refresh token",
		});
	}

	const stored = JSON.parse(raw) as StoredRefreshToken;
	if (stored.clientId !== input.clientId) {
		throw new HTTPException(401, { message: "Client mismatch" });
	}

	await redis.set(usedKey, stored.userId, "EX", TOKEN_TTL_SECONDS.REFRESH);

	return issueUserTokenSet({
		userId: stored.userId,
		clientId: stored.clientId,
		scope: stored.scope,
		familyId: stored.familyId,
	});
}

export async function exchangeClientCredentials(input: {
	clientId: string;
	clientSecret: string;
	scope?: string;
}) {
	const client = await prisma.oAuthClient.findUnique({
		where: { id: input.clientId },
	});
	if (!client) {
		throw new HTTPException(401, { message: "Invalid client credentials" });
	}

	const validSecret = await Bun.password.verify(
		input.clientSecret,
		client.secretHash,
	);
	if (!validSecret) {
		throw new HTTPException(401, { message: "Invalid client credentials" });
	}

	const scope = input.scope ?? client.scopes.join(" ");
	const accessToken = await signJwt(
		{
			purpose: TOKEN_PURPOSE.ACCESS,
			scope,
			client_id: client.id,
		},
		{
			subject: client.id,
			audience: client.id,
			expiresInSeconds: TOKEN_TTL_SECONDS.ACCESS,
		},
	);

	return {
		access_token: accessToken,
		token_type: "Bearer",
		expires_in: TOKEN_TTL_SECONDS.ACCESS,
		scope,
	};
}

export async function revokeRefreshToken(token: string) {
	await redis.del(`${REDIS_PREFIX.REFRESH}${token}`);
}
