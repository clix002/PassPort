import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { env } from "@/lib/env";
import { createAdminRoutes } from "@/modules/admin/admin.routes";
import { createAuthRoutes } from "@/modules/auth/auth.routes";
import { getSession } from "@/modules/auth/session.service";
import { createOAuthRoutes } from "@/modules/oauth/oauth.routes";

const app = new Hono();

app.use(
	"/*",
	cors({
		origin: (origin) => origin || "*",
		credentials: true,
	}),
);

app.onError((err, c) => {
	if (err instanceof HTTPException) {
		return c.json({ error: err.message }, err.status);
	}
	console.error(err);
	return c.json({ error: "Internal server error" }, 500);
});

app.get("/health", (c) => c.json({ status: "ok", service: "passport" }));

app.get("/", async (c) => {
	const session = await getSession(c);
	const testAuthorizeUrl =
		"/authorize?response_type=code&client_id=threadslite&redirect_uri=http://localhost:5173/callback&scope=openid+profile+email&state=xyz123";

	return c.html(
		<html lang="en">
			<head>
				<meta charSet="utf-8" />
				<title>PassPort — OAuth2 / OIDC</title>
			</head>
			<body style="font-family:system-ui;background:#09090b;color:#fafafa;padding:40px;max-width:640px;margin:0 auto;">
				<h1>PassPort</h1>
				<p style="color:#a1a1aa">
					Centralized OAuth2 / OIDC Authorization Server (mini-Clerk / Auth0).
				</p>

				{session ? (
					<div style="background:#18181b;border:1px solid #10b98166;padding:16px;border-radius:10px;margin:20px 0;">
						<strong>SSO Session Active:</strong> {session.name} ({session.email}
						)
						<div style="margin-top:12px;display:flex;gap:12px;flex-wrap:wrap;">
							<a
								href={testAuthorizeUrl}
								style="background:#fafafa;color:#09090b;padding:8px 12px;border-radius:6px;text-decoration:none;font-weight:600;font-size:13px;"
							>
								Test OAuth Consent (ThreadsLite) →
							</a>
							<form method="post" action="/logout" style="margin:0;">
								<button
									type="submit"
									style="background:#27272a;color:#fafafa;border:0;padding:8px 12px;border-radius:6px;cursor:pointer;font-size:13px;"
								>
									Sign Out
								</button>
							</form>
						</div>
					</div>
				) : (
					<div style="background:#18181b;border:1px solid #27272a;padding:16px;border-radius:10px;margin:20px 0;">
						Not signed in yet.{" "}
						<a href="/login" style="color:#60a5fa">
							Sign In
						</a>{" "}
						or{" "}
						<a href="/register" style="color:#60a5fa">
							Register
						</a>
					</div>
				)}

				<ul>
					<li>
						<a href="/.well-known/openid-configuration" style="color:#60a5fa">
							OIDC Discovery (/.well-known/openid-configuration)
						</a>
					</li>
					<li>
						<a href="/jwks.json" style="color:#60a5fa">
							JWKS Public Keys (/jwks.json)
						</a>
					</li>
					<li>
						<a href={testAuthorizeUrl} style="color:#60a5fa">
							Test OAuth2 Authorize Flow (ThreadsLite)
						</a>
					</li>
				</ul>
			</body>
		</html>,
	);
});

app.route("/", createOAuthRoutes());
app.route("/", createAuthRoutes());
app.route("/admin", createAdminRoutes());

export default {
	port: env.PORT,
	fetch: app.fetch,
};
