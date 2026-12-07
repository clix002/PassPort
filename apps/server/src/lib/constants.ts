export const COOKIE_NAME = {
	SESSION: "pp_session",
	CSRF: "pp_csrf",
} as const;

export const TOKEN_TTL_SECONDS = {
	ACCESS: 60 * 15,
	REFRESH: 60 * 60 * 24 * 7,
	SESSION: 60 * 60 * 24 * 7,
	AUTH_CODE: 60 * 2,
	MAGIC_LINK: 60 * 15,
	EMAIL_VERIFY: 60 * 60 * 24,
} as const;

export const GRANT_TYPE = {
	AUTHORIZATION_CODE: "authorization_code",
	REFRESH_TOKEN: "refresh_token",
	CLIENT_CREDENTIALS: "client_credentials",
} as const;

export type GrantType = (typeof GRANT_TYPE)[keyof typeof GRANT_TYPE];

export const TOKEN_PURPOSE = {
	ACCESS: "access",
	ID: "id",
	MAGIC_LINK: "magic_link",
	EMAIL_VERIFY: "email_verify",
} as const;

export const REDIS_PREFIX = {
	SESSION: "pp:session:",
	USER_SESSIONS: "pp:user_sessions:",
	AUTH_CODE: "pp:auth_code:",
	REFRESH: "pp:refresh:",
	REFRESH_FAMILY_USED: "pp:refresh_used:",
	RATE_LIMIT: "pp:rl:",
	OAUTH_STATE: "pp:oauth_state:",
} as const;

export const DEFAULT_SCOPES = ["openid", "profile", "email"] as const;
