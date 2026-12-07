import { exportJWK, generateKeyPair, type JWK, jwtVerify, SignJWT } from "jose";
import { TOKEN_TTL_SECONDS } from "@/lib/constants";
import { env } from "@/lib/env";

const KEY_ID = "passport-rs256-1";
const ALGORITHM = "RS256";

interface KeyStore {
	privateKey: CryptoKey;
	publicKey: CryptoKey;
	publicJwk: JWK;
}

let keyStorePromise: Promise<KeyStore> | null = null;

function getKeyStore(): Promise<KeyStore> {
	if (!keyStorePromise) {
		keyStorePromise = (async () => {
			const { privateKey, publicKey } = await generateKeyPair(ALGORITHM);
			const jwk = await exportJWK(publicKey);
			return {
				privateKey,
				publicKey,
				publicJwk: {
					...jwk,
					kid: KEY_ID,
					use: "sig",
					alg: ALGORITHM,
				},
			};
		})().catch((err) => {
			keyStorePromise = null;
			throw err;
		});
	}
	return keyStorePromise;
}

export async function getJwks() {
	const { publicJwk } = await getKeyStore();
	return { keys: [publicJwk] };
}

export async function signJwt(
	claims: Record<string, unknown>,
	options: { subject: string; audience?: string; expiresInSeconds?: number },
): Promise<string> {
	const { privateKey } = await getKeyStore();
	const builder = new SignJWT(claims)
		.setProtectedHeader({ alg: ALGORITHM, kid: KEY_ID })
		.setIssuer(env.ISSUER_URL)
		.setSubject(options.subject)
		.setIssuedAt()
		.setExpirationTime(
			`${options.expiresInSeconds ?? TOKEN_TTL_SECONDS.ACCESS}s`,
		);

	if (options.audience) {
		builder.setAudience(options.audience);
	}

	return builder.sign(privateKey);
}

export async function verifyJwt(token: string) {
	const { publicKey } = await getKeyStore();
	return jwtVerify(token, publicKey, { issuer: env.ISSUER_URL });
}
