import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { usePassPort } from "./provider";

export function SignInButton(props: {
	children?: ReactNode;
	className?: string;
	style?: CSSProperties;
	unstyled?: boolean;
}) {
	const { signIn } = usePassPort();
	const defaultStyle: CSSProperties = props.unstyled
		? {}
		: {
				backgroundColor: "var(--pp-primary)",
				color: "var(--pp-primary-fg)",
				borderRadius: "var(--pp-radius)",
				border: "none",
				padding: "8px 16px",
				fontWeight: 600,
				cursor: "pointer",
			};

	return (
		<button
			type="button"
			className={props.className}
			style={{ ...defaultStyle, ...props.style }}
			onClick={() => void signIn()}
		>
			{props.children ?? "Sign in with PassPort"}
		</button>
	);
}

export function UserBadge(props: {
	className?: string;
	style?: CSSProperties;
	unstyled?: boolean;
	signOutLabel?: string;
}) {
	const { user, signOut } = usePassPort();
	if (!user) return null;

	const containerStyle: CSSProperties = props.unstyled
		? {}
		: {
				display: "inline-flex",
				alignItems: "center",
				gap: "10px",
				padding: "6px 12px",
				borderRadius: "var(--pp-radius)",
				border: "1px solid var(--pp-border)",
				backgroundColor: "var(--pp-surface)",
				color: "var(--pp-fg)",
				fontSize: "14px",
			};

	const buttonStyle: CSSProperties = props.unstyled
		? {}
		: {
				backgroundColor: "transparent",
				color: "var(--pp-primary)",
				border: "1px solid var(--pp-border)",
				borderRadius: "var(--pp-radius)",
				padding: "4px 10px",
				cursor: "pointer",
				fontSize: "12px",
			};

	return (
		<div
			className={props.className}
			style={{ ...containerStyle, ...props.style }}
		>
			<span>{user.name}</span>
			<button type="button" style={buttonStyle} onClick={() => void signOut()}>
				{props.signOutLabel ?? "Sign out"}
			</button>
		</div>
	);
}

export function Protect(props: {
	permission: string;
	fallback?: ReactNode;
	children: ReactNode;
}) {
	const { hasPermission } = usePassPort();
	if (!hasPermission(props.permission)) {
		return <>{props.fallback ?? null}</>;
	}
	return <>{props.children}</>;
}

export function PassPortCallback(props: {
	onSuccess?: () => void;
	loadingFallback?: ReactNode;
}) {
	const { completeCallback } = usePassPort();
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		completeCallback()
			.then(() => props.onSuccess?.())
			.catch((err: unknown) => {
				setError(err instanceof Error ? err.message : "Authentication failed");
			});
	}, [completeCallback, props]);

	if (error) return <p>{error}</p>;
	return <>{props.loadingFallback ?? <p>Completing sign in...</p>}</>;
}
