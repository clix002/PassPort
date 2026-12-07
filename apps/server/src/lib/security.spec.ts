import { describe, expect, it } from "vitest";
import { getJwks, signJwt, verifyJwt } from "@/lib/jwks";
import { computeS256Challenge, verifyCodeChallenge } from "@/lib/pkce";

describe("PassPort security primitives", () => {
	it("verifies valid PKCE S256 code_verifier and rejects wrong verifier", () => {
		const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
		const challenge = computeS256Challenge(verifier);

		expect(verifyCodeChallenge(verifier, challenge, "S256")).toBe(true);
		expect(verifyCodeChallenge(`${verifier}x`, challenge, "S256")).toBe(false);
		expect(verifyCodeChallenge(verifier, challenge, "plain")).toBe(false);
	});

	it("signs RS256 JWTs and exposes matching JWKS public key", async () => {
		const token = await signJwt(
			{ permissions: ["boards:write", "incidents:delete"] },
			{ subject: "user-123", audience: "devpulse" },
		);

		const { payload } = await verifyJwt(token);
		const jwks = await getJwks();

		expect(payload.sub).toBe("user-123");
		expect(payload.permissions).toEqual(["boards:write", "incidents:delete"]);
		expect(jwks.keys).toHaveLength(1);
		expect(jwks.keys[0]?.alg).toBe("RS256");
	});
});
