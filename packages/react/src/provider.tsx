import {
	type CSSProperties,
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	clearStoredTokens,
	exchangePassPortCallback,
	fetchPassPortUser,
	type PassPortConfig,
	type PassPortTokens,
	type PassPortUser,
	readStoredTokens,
	refreshPassPortTokens,
	revokePassPortToken,
	startPassPortLogin,
} from "./client";

export interface PassPortAppearance {
	primaryColor?: string;
	primaryTextColor?: string;
	surfaceColor?: string;
	textColor?: string;
	borderColor?: string;
	borderRadius?: string;
}

interface PassPortContextValue {
	user: PassPortUser | null;
	accessToken: string | null;
	isAuthenticated: boolean;
	isLoading: boolean;
	appearance: PassPortAppearance;
	signIn: () => Promise<void>;
	signOut: () => Promise<void>;
	getAccessToken: () => Promise<string | null>;
	completeCallback: (search?: string) => Promise<void>;
	hasPermission: (permission: string) => boolean;
}

const PassPortContext = createContext<PassPortContextValue | null>(null);

export function PassPortProvider(props: {
	config: PassPortConfig;
	appearance?: PassPortAppearance;
	children: ReactNode;
}) {
	const [user, setUser] = useState<PassPortUser | null>(null);
	const [tokens, setTokens] = useState<PassPortTokens | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const refreshInFlight = useRef<Promise<PassPortTokens> | null>(null);

	const getValidTokens =
		useCallback(async (): Promise<PassPortTokens | null> => {
			const current = tokens ?? readStoredTokens();
			if (!current) return null;

			const isExpired =
				current.expiresAt !== undefined && Date.now() >= current.expiresAt;
			if (!isExpired) return current;

			if (!refreshInFlight.current) {
				refreshInFlight.current = refreshPassPortTokens(
					props.config,
					current.refresh_token,
				).finally(() => {
					refreshInFlight.current = null;
				});
			}

			const rotated = await refreshInFlight.current;
			setTokens(rotated);
			return rotated;
		}, [props.config, tokens]);

	useEffect(() => {
		let cancelled = false;
		async function hydrate() {
			try {
				const valid = await getValidTokens();
				if (!valid || cancelled) return;
				const profile = await fetchPassPortUser(
					props.config.issuerUrl,
					valid.access_token,
				);
				if (!cancelled) {
					setTokens(valid);
					setUser(profile);
				}
			} catch {
				clearStoredTokens();
				if (!cancelled) {
					setTokens(null);
					setUser(null);
				}
			} finally {
				if (!cancelled) setIsLoading(false);
			}
		}

		void hydrate();
		return () => {
			cancelled = true;
		};
	}, [getValidTokens, props.config.issuerUrl]);

	const signIn = useCallback(async () => {
		await startPassPortLogin(props.config);
	}, [props.config]);

	const signOut = useCallback(async () => {
		if (tokens?.refresh_token) {
			await revokePassPortToken(props.config.issuerUrl, tokens.refresh_token);
		}
		clearStoredTokens();
		setTokens(null);
		setUser(null);
	}, [props.config.issuerUrl, tokens]);

	const getAccessToken = useCallback(async () => {
		const valid = await getValidTokens();
		return valid?.access_token ?? null;
	}, [getValidTokens]);

	const completeCallback = useCallback(
		async (search = window.location.search) => {
			setIsLoading(true);
			try {
				const nextTokens = await exchangePassPortCallback(
					props.config,
					new URLSearchParams(search),
				);
				const profile = await fetchPassPortUser(
					props.config.issuerUrl,
					nextTokens.access_token,
				);
				setTokens(nextTokens);
				setUser(profile);
			} finally {
				setIsLoading(false);
			}
		},
		[props.config],
	);

	const hasPermission = useCallback(
		(permission: string) => user?.permissions.includes(permission) ?? false,
		[user],
	);

	const appearance = props.appearance ?? {};
	const themeStyle: CSSProperties = {
		"--pp-primary": appearance.primaryColor ?? "#18181b",
		"--pp-primary-fg": appearance.primaryTextColor ?? "#fafafa",
		"--pp-surface": appearance.surfaceColor ?? "#ffffff",
		"--pp-fg": appearance.textColor ?? "#09090b",
		"--pp-border": appearance.borderColor ?? "#e4e4e7",
		"--pp-radius": appearance.borderRadius ?? "8px",
	} as CSSProperties;

	return (
		<PassPortContext.Provider
			value={{
				user,
				accessToken: tokens?.access_token ?? null,
				isAuthenticated: Boolean(user && tokens?.access_token),
				isLoading,
				appearance,
				signIn,
				signOut,
				getAccessToken,
				completeCallback,
				hasPermission,
			}}
		>
			<div style={themeStyle}>{props.children}</div>
		</PassPortContext.Provider>
	);
}

export function usePassPort(): PassPortContextValue {
	const ctx = useContext(PassPortContext);
	if (!ctx) {
		throw new Error("usePassPort must be used inside PassPortProvider");
	}
	return ctx;
}
