import nodemailer from "nodemailer";
import { env } from "@/lib/env";

const transporter = nodemailer.createTransport({
	host: env.SMTP_HOST,
	port: env.SMTP_PORT,
	secure: false,
});

export async function sendMail(input: {
	to: string;
	subject: string;
	html: string;
}) {
	await transporter.sendMail({
		from: '"PassPort Auth" <no-reply@passport.local>',
		to: input.to,
		subject: input.subject,
		html: input.html,
	});
}
