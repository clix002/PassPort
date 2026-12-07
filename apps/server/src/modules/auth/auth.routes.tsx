import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { REDIS_PREFIX } from "@/lib/constants";
import { env } from "@/lib/env";
import { redis } from "@/lib/redis";
import { issueCsrfToken, rateLimit } from "@/lib/security.middleware";
import {
	authenticateUser,
	changeUserPassword,
	registerUser,
	sendMagicLinkEmail,
	upsertGithubUser,
	verifyEmailToken,
	verifyMagicLinkToken,
} from "@/modules/auth/auth.service";
import {
	createSession,
	getSession,
	revokeSession,
} from "@/modules/auth/session.service";
import {
	LoginPageView,
	MessagePageView,
	RegisterPageView,
} from "@/views/pages";

const registerBodySchema = z.object({
	email: z.email(),
	password: z.string().min(8),
	name: z.string().trim().min(2),
});

const loginBodySchema = z.object({
	email: z.email(),
	password: z.string().min(1),
});

const changePasswordSchema = z.object({
	oldPassword: z.string().min(1),
	newPassword: z.string().min(8),
});

const emailSchema = z.object({ email: z.email() });

export function createAuthRoutes() {
	const app = new Hono();

	app.get("/login", (c) => {
		const csrfToken = issueCsrfToken(c);
		const redirectTo = c.req.query("redirect_to");
		return c.html(
			<LoginPageView csrfToken={csrfToken} redirectTo={redirectTo} />,
		);
	});

	app.get("/register", (c) => {
		const csrfToken = issueCsrfToken(c);
		return c.html(<RegisterPageView csrfToken={csrfToken} />);
	});

	app.post(
		"/register",
		rateLimit({ keyPrefix: "register", maxRequests: 10, windowSeconds: 60 }),
		async (c) => {
			const contentType = c.req.header("content-type") ?? "";
			const isJson = contentType.includes("application/json");
			const raw = isJson ? await c.req.json() : await c.req.parseBody();
			const parsed = registerBodySchema.safeParse(raw);

			if (!parsed.success) {
				if (isJson) {
					throw new HTTPException(400, {
						message: parsed.error.issues[0]?.message ?? "Invalid input",
					});
				}
				const csrfToken = issueCsrfToken(c);
				return c.html(
					<RegisterPageView
						csrfToken={csrfToken}
						error={parsed.error.issues[0]?.message ?? "Invalid input"}
					/>,
					400,
				);
			}

			const user = await registerUser(parsed.data);
			await createSession(c, user);

			if (isJson) {
				return c.json(
					{
						user: {
							id: user.id,
							email: user.email,
							name: user.name,
							emailVerified: user.emailVerified,
						},
					},
					201,
				);
			}
			return c.redirect("/login");
		},
	);

	app.post(
		"/login",
		rateLimit({ keyPrefix: "login", maxRequests: 5, windowSeconds: 60 }),
		async (c) => {
			const contentType = c.req.header("content-type") ?? "";
			const isJson = contentType.includes("application/json");
			const raw = isJson ? await c.req.json() : await c.req.parseBody();
			const parsed = loginBodySchema.safeParse(raw);

			if (!parsed.success) {
				throw new HTTPException(400, { message: "Invalid email or password" });
			}

			try {
				const user = await authenticateUser(parsed.data);
				await createSession(c, user);

				if (isJson) {
					return c.json({
						user: { id: user.id, email: user.email, name: user.name },
					});
				}
				const redirectTo =
					typeof raw.redirect_to === "string" && raw.redirect_to.startsWith("/")
						? raw.redirect_to
						: "/";
				return c.redirect(redirectTo);
			} catch (err) {
				if (isJson) throw err;
				const csrfToken = issueCsrfToken(c);
				return c.html(
					<LoginPageView csrfToken={csrfToken} error="Invalid credentials" />,
					401,
				);
			}
		},
	);

	app.post("/logout", async (c) => {
		await revokeSession(c);
		return c.json({ ok: true });
	});

	app.post(
		"/change-password",
		zValidator("json", changePasswordSchema),
		async (c) => {
			const session = await getSession(c);
			if (!session) {
				throw new HTTPException(401, { message: "Not authenticated" });
			}
			const body = c.req.valid("json");
			await changeUserPassword({ userId: session.userId, ...body });
			return c.json({ ok: true });
		},
	);

	app.get("/verify", async (c) => {
		const token = c.req.query("token");
		if (!token) {
			throw new HTTPException(400, { message: "Missing verification token" });
		}
		await verifyEmailToken(token);
		return c.html(
			<MessagePageView
				title="Email Verified"
				message="Your email has been verified. You can now sign in."
			/>,
		);
	});

	app.post(
		"/resend-verification",
		zValidator("json", emailSchema),
		async (c) => {
			const { email } = c.req.valid("json");
			await sendMagicLinkEmail(email);
			return c.json({ ok: true });
		},
	);

	app.post(
		"/login/magic-link",
		rateLimit({ keyPrefix: "magic", maxRequests: 5, windowSeconds: 60 }),
		zValidator("json", emailSchema),
		async (c) => {
			const { email } = c.req.valid("json");
			await sendMagicLinkEmail(email);
			return c.json({ ok: true });
		},
	);

	app.get("/login/verify", async (c) => {
		const token = c.req.query("token");
		if (!token) {
			throw new HTTPException(400, { message: "Missing magic link token" });
		}
		const user = await verifyMagicLinkToken(token);
		await createSession(c, user);
		return c.html(
			<MessagePageView
				title="Signed in"
				message={`Welcome back, ${user.name}! Your SSO session is active.`}
			/>,
		);
	});

	app.get("/login/github", async (c) => {
		const state = crypto.randomUUID();
		await redis.set(`${REDIS_PREFIX.OAUTH_STATE}${state}`, "1", "EX", 300);

		const params = new URLSearchParams({
			client_id: env.GITHUB_CLIENT_ID,
			redirect_uri: `${env.ISSUER_URL}/callback/github`,
			scope: "read:user user:email",
			state,
		});
		return c.redirect(
			`https://github.com/login/oauth/authorize?${params.toString()}`,
		);
	});

	app.get("/callback/github", async (c) => {
		const code = c.req.query("code");
		const state = c.req.query("state");
		if (!code || !state) {
			throw new HTTPException(400, { message: "Missing OAuth code or state" });
		}

		const validState = await redis.getdel(
			`${REDIS_PREFIX.OAUTH_STATE}${state}`,
		);
		if (!validState) {
			throw new HTTPException(403, { message: "Invalid OAuth state" });
		}

		const tokenRes = await fetch(
			"https://github.com/login/oauth/access_token",
			{
				method: "POST",
				headers: {
					Accept: "application/json",
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					client_id: env.GITHUB_CLIENT_ID,
					client_secret: env.GITHUB_CLIENT_SECRET,
					code,
				}),
			},
		);

		const tokenJson = (await tokenRes.json()) as { access_token?: string };
		if (!tokenJson.access_token) {
			throw new HTTPException(401, {
				message: "Failed to exchange GitHub code",
			});
		}

		const profileRes = await fetch("https://api.github.com/user", {
			headers: { Authorization: `Bearer ${tokenJson.access_token}` },
		});
		const profile = (await profileRes.json()) as {
			id: number;
			name?: string;
			login: string;
			email?: string;
		};

		const user = await upsertGithubUser({
			githubId: String(profile.id),
			email: profile.email ?? `${profile.login}@users.noreply.github.com`,
			name: profile.name ?? profile.login,
		});

		await createSession(c, user);
		return c.redirect("/");
	});

	return app;
}
