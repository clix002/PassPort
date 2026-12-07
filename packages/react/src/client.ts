const VERIFIER_STORAGE_KEY = "passport:pkce_verifier";
const STATE_STORAGE_KEY = "passport:oauth_state";
const SESSION_STORAGE_KEY = "passport:tokens";

function toBase64Url(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary)
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
}

export function generateRandomString(byteLength = 48): string {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return toBase64Url(bytes);
}

export async function computeS256Challenge(verifier: string): Promise<string> {
	const encoded = new TextEncoder().encode(verifier);
	const digest = await crypto.subtle.digest("SHA-256", encoded);
	return toBase64Url(new Uint8Array(digest));
}

export interface PassPortConfig {
	issuerUrl: string;
	clientId: string;
	redirectUri: string;
	scope?: string;
}

export interface PassPortTokens {
	access_token: string;
	refresh_token: string;
	id_token: string;
	token_type: string;
	expires_in: number;
	scope: string;
	expiresAt?: number;
}

export interface PassPortUser {
	sub: string;
	email: string;
	name: string;
	email_verified: boolean;
	roles: string[];
	permissions: string[];
}

export function saveStoredTokens(tokens: PassPortTokens): PassPortTokens {
	const enriched: PassPortTokens = {
		...tokens,
		expiresAt: Date.now() + tokens.expires_in * 1000 - 15_000,
	};
	localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(enriched));
	return enriched;
}

export function readStoredTokens(): PassPortTokens | null {
	try {
		const raw = localStorage.getItem(SESSION_STORAGE_KEY);
		if (!raw) return null;
		return JSON.parse(raw) as PassPortTokens;
	} catch {
		return null;
	}
}

export function clearStoredTokens(): void {
	localStorage.removeItem(SESSION_STORAGE_KEY);
}

export async function startPassPortLogin(
	config: PassPortConfig,
): Promise<void> {
	const verifier = generateRandomString(48);
	const state = generateRandomString(24);
	const challenge = await computeS256Challenge(verifier);

	sessionStorage.setItem(VERIFIER_STORAGE_KEY, verifier);
	sessionStorage.setItem(STATE_STORAGE_KEY, state);

	const params = new URLSearchParams({
		response_type: "code",
		client_id: config.clientId,
		redirect_uri: config.redirectUri,
		scope: config.scope ?? "openid profile email",
		state,
		code_challenge: challenge,
		code_challenge_method: "S256",
	});

	window.location.assign(`${config.issuerUrl}/authorize?${params.toString()}`);
}

export async function exchangePassPortCallback(
	config: PassPortConfig,
	searchParams: URLSearchParams,
): Promise<PassPortTokens> {
	const error = searchParams.get("error");
	if (error) {
		throw new Error(`OAuth error: ${error}`);
	}

	const code = searchParams.get("code");
	const state = searchParams.get("state");
	const expectedState = sessionStorage.getItem(STATE_STORAGE_KEY);
	const verifier = sessionStorage.getItem(VERIFIER_STORAGE_KEY);

	sessionStorage.removeItem(STATE_STORAGE_KEY);
	sessionStorage.removeItem(VERIFIER_STORAGE_KEY);

	if (!code || !state || state !== expectedState || !verifier) {
		throw new Error("Invalid OAuth callback state or missing PKCE verifier");
	}

	const res = await fetch(`${config.issuerUrl}/token`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			grant_type: "authorization_code",
			code,
			client_id: config.clientId,
			redirect_uri: config.redirectUri,
			code_verifier: verifier,
		}),
	});

	if (!res.ok) {
		throw new Error(`Token exchange failed (${res.status})`);
	}

	const tokens = (await res.json()) as PassPortTokens;
	return saveStoredTokens(tokens);
}

export async function refreshPassPortTokens(
	config: PassPortConfig,
	refreshToken: string,
): Promise<PassPortTokens> {
	const res = await fetch(`${config.issuerUrl}/token`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			grant_type: "refresh_token",
			refresh_token: refreshToken,
			client_id: config.clientId,
		}),
	});

	if (!res.ok) {
		clearStoredTokens();
		throw new Error(`Token refresh failed (${res.status})`);
	}

	const tokens = (await res.json()) as PassPortTokens;
	return saveStoredTokens(tokens);
}

export async function revokePassPortToken(
	issuerUrl: string,
	token: string,
): Promise<void> {
	await fetch(`${issuerUrl}/token/revoke`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ token }),
	}).catch(() => {});
}

export async function fetchPassPortUser(
	issuerUrl: string,
	accessToken: string,
): Promise<PassPortUser> {
	const res = await fetch(`${issuerUrl}/userinfo`, {
		headers: { Authorization: `Bearer ${accessToken}` },
	});
	if (!res.ok) {
		throw new Error(`Failed to fetch userinfo (${res.status})`);
	}
	return (await res.json()) as PassPortUser;
}
