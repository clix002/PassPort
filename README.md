# PassPort

Servidor OAuth2 / OIDC centralizado (estilo Auth0 / Clerk propio) con Authorization Code + PKCE (`S256`), Refresh Token Rotation, RBAC granular, SSO en Redis, Social Login (GitHub), firma JWT RS256 + JWKS y SDK `@passport/react` personalizable.

## Capturas (Evidencia E2E)

| Login SSO | Sesión Activa |
| :---: | :---: |
| ![PassPort Login](./docs/login.png) | ![PassPort SSO](./docs/sso.png) |

| Consentimiento OAuth2 | Intercambio PKCE + `/userinfo` (200 OK) |
| :---: | :---: |
| ![PassPort Consent](./docs/consent.png) | ![PassPort PKCE E2E](./docs/pkce-e2e.png) |

## Stack

- **Monorepo:** Bun + Turborepo + Biome + Lefthook
- **Backend (`apps/server`):** Hono + Prisma 7 (`@prisma/adapter-pg`) + PostgreSQL + Redis + Zod v4 + `jose` (RS256 JWKS) + Nodemailer (Mailpit)
- **SDK Frontend (`packages/react`):** `@passport/react` (`PassPortProvider`, `usePassPort`, `SignInButton`, `UserBadge`, `Protect`, `PassPortCallback`) con theming por CSS variables (`--pp-*`) y modo `unstyled`
- **Infraestructura (`db/`):** PostgreSQL, Redis y Mailpit (`compose.yml`)

## Características principales

- **OAuth2 / OIDC + PKCE (`S256`):** flujo Authorization Code seguro para SPAs sin secretos en el navegador, OIDC Discovery (`/.well-known/openid-configuration`) y `/jwks.json`
- **JWT RS256 + Refresh Token Rotation:** firma asimétrica con promesa JWKS deduplicada, renovación transparente en `PassPortProvider` y revocación en `/token/revoke`
- **RBAC por roles y permisos:** validación de permisos en backend y guard declarativo `<Protect permission="...">` en React
- **Totalmente personalizable:** `PassPortAppearance` (`primary`, `surface`, `radius`, etc.) + `className`, `style` y `unstyled` para integrarse con Tailwind, shadcn/ui o HeroUI

## Estructura

```text
PassPort/
├── apps/server/     # Servidor Hono OAuth2/OIDC + Prisma 7 + Vitest
├── packages/react/  # SDK @passport/react (PKCE client, Provider, UI & RBAC)
└── db/              # PostgreSQL, Redis y Mailpit (podman/docker compose)
```

## Inicio rápido

1. **Instalar dependencias:**
   ```bash
   bun install
   ```

2. **Levantar servicios (PostgreSQL, Redis, Mailpit):**
   ```bash
   cd db && podman-compose up -d   # o docker compose up -d
   ```

3. **Sincronizar esquema y cargar seed:**
   ```bash
   cd ../apps/server
   bun run db:push
   bun run db:seed
   ```

4. **Iniciar en desarrollo:**
   ```bash
   cd ../.. && bun run dev
   ```

## Scripts

- `bun run dev` — inicia `apps/server` en `http://localhost:3002`
- `bun run check:fix` — formatea y valida todo el monorepo con Biome
- `bunx turbo run build` — verifica tipos TypeScript en `server` y `@passport/react`
- `bunx turbo run test` — ejecuta la suite de pruebas en Vitest
