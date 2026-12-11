# Assistance Dispatch Frontend (Turborepo)

Monorepo powered by **pnpm workspaces** and **Turborepo**, sharing the UI design system, MapLibre (`mapcn`) components, API client, and SignalR hub integration between the Client/Operator app and the Provider Console.

## Workspace Layout

- `apps/client` (`@dispatch/client`, port `3000`): Insured assistance request, live tracking, history, and operator dashboard.
- `apps/provider` (`@dispatch/provider`, port `3001`): Provider web panel for availability toggling, periodic GPS updates, incoming real-time offers (accept/decline), job execution lifecycle, history, and unit settings.
- `packages/ui` (`@dispatch/ui`): Shared Tailwind v4 theme tokens, MapLibre map primitives (`mapcn`), `AppSidebar`, `StatusBadge`, `RouteEndpoints`, `AddressAutocomplete`, `AppToaster`, `ErrorFallback`, and routing/address utilities.
- `packages/hooks` (`@dispatch/hooks`): Shared React hooks (`useDispatchHub`, `useResolvedProvider`, `useAnimatedProgress`, `useSyncedRouteProgress`).
- `packages/api` (`@dispatch/api`): Shared pure-TypeScript DTOs, SignalR event types, HTTP client (`dispatchApi`), and formatting helpers.
- `packages/config` (`@dispatch/config`): Shared ESLint, TypeScript, and Prettier configurations.

## Commands

Run from `frontend/`:

```bash
pnpm install

# Run both apps in parallel (client :3000 + provider :3001)
pnpm dev

# Or run a single app
pnpm dev:client
pnpm dev:provider

# Quality checks & production builds
pnpm typecheck
pnpm lint
pnpm build
```
