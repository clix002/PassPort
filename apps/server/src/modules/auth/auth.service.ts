import { HTTPException } from "hono/http-exception";
import { TOKEN_PURPOSE, TOKEN_TTL_SECONDS } from "@/lib/constants";
import { env } from "@/lib/env";
import { signJwt, verifyJwt } from "@/lib/jwks";
import { sendMail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";

export async function getUserWithPermissions(userId: string) {
	const user = await prisma.user.findUnique({
		where: { id: userId },
		include: { roles: { include: { role: true } } },
	});
	if (!user) return null;

	const permissions = [
		...new Set(user.roles.flatMap((ur) => ur.role.permissions)),
	];
	const roles = user.roles.map((ur) => ur.role.name);

	return {
		id: user.id,
		email: user.email,
		name: user.name,
		emailVerified: user.emailVerified,
		roles,
		permissions,
	};
}

export async function registerUser(input: {
	email: string;
	password: string;
	name: string;
}) {
	const email = input.email.trim().toLowerCase();
	const existing = await prisma.user.findUnique({ where: { email } });
	if (existing) {
		throw new HTTPException(409, { message: "Email already registered" });
	}

	const passwordHash = await Bun.password.hash(input.password);
	const user = await prisma.user.create({
		data: {
			email,
			passwordHash,
			name: input.name.trim(),
		},
	});

	const verifyToken = await signJwt(
		{ purpose: TOKEN_PURPOSE.EMAIL_VERIFY },
		{ subject: user.id, expiresInSeconds: TOKEN_TTL_SECONDS.EMAIL_VERIFY },
	);

	await sendMail({
		to: user.email,
		subject: "Verify your PassPort email",
		html: `<p>Click to verify: <a href="${env.ISSUER_URL}/verify?token=${verifyToken}">Verify Email</a></p>`,
	}).catch(() => {});

	return user;
}

export async function authenticateUser(input: {
	email: string;
	password: string;
}) {
	const email = input.email.trim().toLowerCase();
	const user = await prisma.user.findUnique({ where: { email } });
	if (!user?.passwordHash) {
		throw new HTTPException(401, { message: "Invalid credentials" });
	}

	const ok = await Bun.password.verify(input.password, user.passwordHash);
	if (!ok) {
		throw new HTTPException(401, { message: "Invalid credentials" });
	}

	return user;
}

export async function changeUserPassword(input: {
	userId: string;
	oldPassword: string;
	newPassword: string;
}) {
	const user = await prisma.user.findUnique({ where: { id: input.userId } });
	if (!user?.passwordHash) {
		throw new HTTPException(400, { message: "Password not set for user" });
	}

	const ok = await Bun.password.verify(input.oldPassword, user.passwordHash);
	if (!ok) {
		throw new HTTPException(401, { message: "Current password is incorrect" });
	}

	const nextHash = await Bun.password.hash(input.newPassword);
	await prisma.user.update({
		where: { id: user.id },
		data: { passwordHash: nextHash },
	});
}

export async function verifyEmailToken(token: string) {
	const { payload } = await verifyJwt(token);
	if (payload.purpose !== TOKEN_PURPOSE.EMAIL_VERIFY || !payload.sub) {
		throw new HTTPException(400, { message: "Invalid verification token" });
	}

	return prisma.user.update({
		where: { id: payload.sub },
		data: { emailVerified: true },
	});
}

export async function sendMagicLinkEmail(emailInput: string) {
	const email = emailInput.trim().toLowerCase();
	const user = await prisma.user.findUnique({ where: { email } });
	if (!user) return;

	const token = await signJwt(
		{ purpose: TOKEN_PURPOSE.MAGIC_LINK },
		{ subject: user.id, expiresInSeconds: TOKEN_TTL_SECONDS.MAGIC_LINK },
	);

	await sendMail({
		to: user.email,
		subject: "Your PassPort Magic Login Link",
		html: `<p>Sign in with one click: <a href="${env.ISSUER_URL}/login/verify?token=${token}">Sign in to PassPort</a></p>`,
	});
}

export async function verifyMagicLinkToken(token: string) {
	const { payload } = await verifyJwt(token);
	if (payload.purpose !== TOKEN_PURPOSE.MAGIC_LINK || !payload.sub) {
		throw new HTTPException(401, { message: "Invalid or expired magic link" });
	}

	const user = await prisma.user.findUnique({ where: { id: payload.sub } });
	if (!user) {
		throw new HTTPException(401, { message: "User not found" });
	}

	return user;
}

export async function upsertGithubUser(profile: {
	githubId: string;
	email: string;
	name: string;
}) {
	const existing = await prisma.user.findUnique({
		where: { githubId: profile.githubId },
	});
	if (existing) return existing;

	return prisma.user.upsert({
		where: { email: profile.email.toLowerCase() },
		update: { githubId: profile.githubId, emailVerified: true },
		create: {
			email: profile.email.toLowerCase(),
			name: profile.name,
			githubId: profile.githubId,
			emailVerified: true,
		},
	});
}
