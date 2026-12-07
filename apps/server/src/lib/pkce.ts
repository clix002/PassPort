import { createHash, timingSafeEqual } from "node:crypto";

export function computeS256Challenge(codeVerifier: string): string {
	return createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
}

export function verifyCodeChallenge(
	codeVerifier: string,
	expectedChallenge: string,
	method: string,
): boolean {
	if (method !== "S256") return false;
	if (codeVerifier.length < 43 || codeVerifier.length > 128) return false;

	const computed = computeS256Challenge(codeVerifier);
	const a = Buffer.from(computed);
	const b = Buffer.from(expectedChallenge);
	if (a.length !== b.length) return false;

	return timingSafeEqual(a, b);
}
