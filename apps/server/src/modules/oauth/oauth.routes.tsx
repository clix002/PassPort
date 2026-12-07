import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { GRANT_TYPE, type GrantType } from "@/lib/constants";
import { env } from "@/lib/env";
import { getJwks, verifyJwt } from "@/lib/jwks";
import { prisma } from "@/lib/prisma";
import { issueCsrfToken, verifyCsrf } from "@/lib/security.middleware";
import { getUserWithPermissions } from "@/modules/auth/auth.service";
import { getSession } from "@/modules/auth/session.service";
import {
	createAuthorizationCode,
	exchangeAuthorizationCode,
	exchangeClientCredentials,
	revokeRefreshToken,
	rotateRefreshToken,
} from "@/modules/oauth/token.service";
import { ConsentPageView } from "@/views/pages";

const authorizeQuerySchema = z.object({
	response_type: z.literal("code"),
	client_id: z.string().min(1),
	redirect_uri: z.url(),
	scope: z.string().default("openid profile email"),
	state: z.string().optional(),
	code_challenge: z.string().optional(),
	code_challenge_method: z.literal("S256").optional(),
});

export function createOAuthRoutes() {
	const app = new Hono();

	app.get("/.well-known/openid-configuration", (c) => {
		return c.json({
			issuer: env.ISSUER_URL,
			authorization_endpoint: `${env.ISSUER_URL}/authorize`,
			token_endpoint: `${env.ISSUER_URL}/token`,
			userinfo_endpoint: `${env.ISSUER_URL}/userinfo`,
			jwks_uri: `${env.ISSUER_URL}/jwks.json`,
			revocation_endpoint: `${env.ISSUER_URL}/token/revoke`,
			response_types_supported: ["code"],
			grant_types_supported: Object.values(GRANT_TYPE),
			subject_types_supported: ["public"],
			id_token_signing_alg_values_supported: ["RS256"],
			code_challenge_methods_supported: ["S256"],
			scopes_supported: ["openid", "profile", "email"],
		});
	});

	app.get("/jwks.json", async (c) => {
		return c.json(await getJwks());
	});

	app.get("/authorize", async (c) => {
		const parsed = authorizeQuerySchema.safeParse(c.req.query());
		if (!parsed.success) {
			throw new HTTPException(400, {
				message: parsed.error.issues[0]?.message ?? "Invalid authorize request",
			});
		}

		const query = parsed.data;
		const client = await prisma.oAuthClient.findUnique({
			where: { id: query.client_id },
		});

		if (!client?.redirectUris.includes(query.redirect_uri)) {
			throw new HTTPException(400, {
				message: "Unknown client_id or invalid redirect_uri",
			});
		}

		const session = await getSession(c);
		if (!session) {
			const currentUrl = c.req.path + new URL(c.req.url).search;
			return c.redirect(`/login?redirect_to=${encodeURIComponent(currentUrl)}`);
		}

		const csrfToken = issueCsrfToken(c);
		return c.html(
			<ConsentPageView
				csrfToken={csrfToken}
				clientName={client.name}
				clientId={client.id}
				redirectUri={query.redirect_uri}
				scope={query.scope}
				state={query.state}
				codeChallenge={query.code_challenge}
				codeChallengeMethod={query.code_challenge_method}
				userEmail={session.email}
			/>,
		);
	});

	app.post("/authorize/consent", verifyCsrf, async (c) => {
		const session = await getSession(c);
		if (!session) {
			throw new HTTPException(401, { message: "Session required" });
		}

		const body = await c.req.parseBody();
		const redirectUri = String(body.redirect_uri ?? "");
		const clientId = String(body.client_id ?? "");
		const scope = String(body.scope ?? "openid profile email");
		const state = typeof body.state === "string" ? body.state : undefined;

		if (body.approve !== "true") {
			const deniedUrl = new URL(redirectUri);
			deniedUrl.searchParams.set("error", "access_denied");
			if (state) deniedUrl.searchParams.set("state", state);
			return c.redirect(deniedUrl.toString());
		}

		const code = await createAuthorizationCode({
			userId: session.userId,
			clientId,
			redirectUri,
			scope,
			codeChallenge:
				typeof body.code_challenge === "string"
					? body.code_challenge
					: undefined,
			codeChallengeMethod:
				typeof body.code_challenge_method === "string"
					? body.code_challenge_method
					: undefined,
		});

		const callbackUrl = new URL(redirectUri);
		callbackUrl.searchParams.set("code", code);
		if (state) callbackUrl.searchParams.set("state", state);

		return c.redirect(callbackUrl.toString());
	});

	app.post("/token", async (c) => {
		const contentType = c.req.header("content-type") ?? "";
		const raw = contentType.includes("application/json")
			? ((await c.req.json()) as Record<string, string>)
			: ((await c.req.parseBody()) as Record<string, string>);

		const grantType = raw.grant_type as GrantType;

		const grantHandlers: Record<GrantType, () => Promise<unknown>> = {
			[GRANT_TYPE.AUTHORIZATION_CODE]: () =>
				exchangeAuthorizationCode({
					code: raw.code ?? "",
					clientId: raw.client_id ?? "",
					redirectUri: raw.redirect_uri ?? "",
					codeVerifier: raw.code_verifier,
				}),
			[GRANT_TYPE.REFRESH_TOKEN]: () =>
				rotateRefreshToken({
					refreshToken: raw.refresh_token ?? "",
					clientId: raw.client_id ?? "",
				}),
			[GRANT_TYPE.CLIENT_CREDENTIALS]: () =>
				exchangeClientCredentials({
					clientId: raw.client_id ?? "",
					clientSecret: raw.client_secret ?? "",
					scope: raw.scope,
				}),
		};

		const handler = grantHandlers[grantType];
		if (!handler) {
			throw new HTTPException(400, { message: "Unsupported grant_type" });
		}

		const tokens = await handler();
		return c.json(tokens);
	});

	app.post("/token/revoke", async (c) => {
		const body = (await c.req.json().catch(() => ({}))) as {
			token?: string;
		};
		if (body.token) {
			await revokeRefreshToken(body.token);
		}
		return c.json({ ok: true });
	});

	app.get("/userinfo", async (c) => {
		const auth = c.req.header("Authorization");
		if (!auth?.startsWith("Bearer ")) {
			throw new HTTPException(401, { message: "Missing bearer token" });
		}

		let payload: { sub?: string };
		try {
			({ payload } = await verifyJwt(auth.slice(7)));
		} catch {
			throw new HTTPException(401, { message: "Invalid or expired token" });
		}
		if (!payload.sub) {
			throw new HTTPException(401, { message: "Invalid token subject" });
		}

		const user = await getUserWithPermissions(payload.sub);
		if (!user) {
			throw new HTTPException(404, { message: "User not found" });
		}

		return c.json({
			sub: user.id,
			email: user.email,
			name: user.name,
			email_verified: user.emailVerified,
			roles: user.roles,
			permissions: user.permissions,
		});
	});

	return app;
}
