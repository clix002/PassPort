import type { Child } from "hono/jsx";

function PageLayout({ title, children }: { title: string; children: Child }) {
	return (
		<html lang="en">
			<head>
				<meta charSet="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<title>{title} — PassPort</title>
				<style>{`
					body { font-family: system-ui, sans-serif; background: #09090b; color: #fafafa; margin: 0; display: grid; place-items: center; min-height: 100vh; }
					.card { width: 100%; max-width: 400px; background: #18181b; border: 1px solid #27272a; border-radius: 12px; padding: 24px; box-sizing: border-box; }
					h1 { margin: 0 0 8px; font-size: 20px; }
					p { margin: 0 0 16px; color: #a1a1aa; font-size: 14px; }
					label { display: block; font-size: 13px; margin-bottom: 6px; color: #d4d4d8; }
					input { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid #3f3f46; background: #09090b; color: #fafafa; margin-bottom: 14px; box-sizing: border-box; }
					button { width: 100%; padding: 10px; border-radius: 8px; border: 0; background: #fafafa; color: #09090b; font-weight: 600; cursor: pointer; }
					button.secondary { background: #27272a; color: #fafafa; margin-top: 8px; }
					.err { background: #7f1d1d; color: #fecaca; padding: 10px; border-radius: 8px; font-size: 13px; margin-bottom: 14px; }
					.link { display: inline-block; margin-top: 12px; color: #a1a1aa; font-size: 13px; text-decoration: none; }
					ul { margin: 0 0 18px; padding-left: 18px; font-size: 14px; color: #d4d4d8; }
				`}</style>
			</head>
			<body>
				<div class="card">{children}</div>
			</body>
		</html>
	);
}

export function LoginPageView(props: {
	csrfToken: string;
	redirectTo?: string;
	error?: string;
}) {
	return (
		<PageLayout title="Sign in">
			<h1>Sign in to PassPort</h1>
			<p>Single Sign-On for ScrumBoard, ThreadsLite, and DevPulse.</p>
			{props.error && <div class="err">{props.error}</div>}
			<form method="post" action="/login">
				<input type="hidden" name="_csrf" value={props.csrfToken} />
				{props.redirectTo && (
					<input type="hidden" name="redirect_to" value={props.redirectTo} />
				)}
				<label for="email">Email</label>
				<input id="email" name="email" type="email" required />
				<label for="password">Password</label>
				<input id="password" name="password" type="password" required />
				<button type="submit">Continue</button>
			</form>
			<a class="link" href="/login/github">
				Continue with GitHub →
			</a>
			<br />
			<a class="link" href="/register">
				Create an account
			</a>
		</PageLayout>
	);
}

export function RegisterPageView(props: { csrfToken: string; error?: string }) {
	return (
		<PageLayout title="Create account">
			<h1>Create PassPort account</h1>
			<p>One account across all your apps.</p>
			{props.error && <div class="err">{props.error}</div>}
			<form method="post" action="/register">
				<input type="hidden" name="_csrf" value={props.csrfToken} />
				<label for="name">Name</label>
				<input id="name" name="name" type="text" required />
				<label for="email">Email</label>
				<input id="email" name="email" type="email" required />
				<label for="password">Password</label>
				<input id="password" name="password" type="password" required />
				<button type="submit">Create account</button>
			</form>
			<a class="link" href="/login">
				Already have an account? Sign in
			</a>
		</PageLayout>
	);
}

export function ConsentPageView(props: {
	csrfToken: string;
	clientName: string;
	clientId: string;
	redirectUri: string;
	scope: string;
	state?: string;
	codeChallenge?: string;
	codeChallengeMethod?: string;
	userEmail: string;
}) {
	const scopes = props.scope.split(/\s+/).filter(Boolean);

	return (
		<PageLayout title="Authorize">
			<h1>Authorize {props.clientName}</h1>
			<p>
				Signed in as <strong>{props.userEmail}</strong>. This app requests
				access to:
			</p>
			<ul>
				{scopes.map((s) => (
					<li key={s}>{s}</li>
				))}
			</ul>
			<form method="post" action="/authorize/consent">
				<input type="hidden" name="_csrf" value={props.csrfToken} />
				<input type="hidden" name="client_id" value={props.clientId} />
				<input type="hidden" name="redirect_uri" value={props.redirectUri} />
				<input type="hidden" name="scope" value={props.scope} />
				{props.state && (
					<input type="hidden" name="state" value={props.state} />
				)}
				{props.codeChallenge && (
					<input
						type="hidden"
						name="code_challenge"
						value={props.codeChallenge}
					/>
				)}
				{props.codeChallengeMethod && (
					<input
						type="hidden"
						name="code_challenge_method"
						value={props.codeChallengeMethod}
					/>
				)}
				<button type="submit" name="approve" value="true">
					Approve
				</button>
				<button type="submit" name="approve" value="false" class="secondary">
					Deny
				</button>
			</form>
		</PageLayout>
	);
}

export function MessagePageView(props: { title: string; message: string }) {
	return (
		<PageLayout title={props.title}>
			<h1>{props.title}</h1>
			<p>{props.message}</p>
			<a class="link" href="/login">
				Back to login
			</a>
		</PageLayout>
	);
}
