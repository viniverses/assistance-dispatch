# Assistance Dispatch

> Real-time roadside assistance dispatch platform connecting insured drivers, service providers (tow trucks, flatbeds, and taxis), and insurance operators — built with **.NET 10**, **Clean Architecture**, **DDD**, **PostgreSQL + PostGIS**, **RabbitMQ + MassTransit Saga**, **SignalR**, and a **Next.js 16 Turborepo** frontend.

[![.NET 10](https://img.shields.io/badge/.NET-10.0-512BD4?logo=dotnet&logoColor=white)](https://dotnet.microsoft.com/)
[![PostgreSQL + PostGIS](https://img.shields.io/badge/PostgreSQL_17-PostGIS_3.5-4169E1?logo=postgresql&logoColor=white)](https://postgis.net/)
[![RabbitMQ](https://img.shields.io/badge/RabbitMQ-4.x-FF6600?logo=rabbitmq&logoColor=white)](https://www.rabbitmq.com/)
[![MassTransit](https://img.shields.io/badge/MassTransit-Saga_%2B_Outbox-2B7BB9)](https://masstransit.io/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![Turborepo](https://img.shields.io/badge/Turborepo-Monorepo-EF4444?logo=turborepo&logoColor=white)](https://turbo.build/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[Live Demo](#live-demo) •
[Preview](#preview) •
[Highlights](#engineering-highlights) •
[Architecture](#system-architecture) •
[Lifecycle](#dispatch-lifecycle) •
[Getting Started](#getting-started) •
[Testing](#testing) •
[Reference](#technical-reference)

---

## Live Demo

| App / Service | Live URL | Notes |
| :--- | :--- | :--- |
| **Client & Operator App** (`@dispatch/client`) | <a href="https://assistance-dispatch-web.vercel.app" target="_blank" rel="noopener noreferrer">assistance-dispatch-web.vercel.app</a> | Request assistance, track live on map, and use the Operator Dashboard |
| **Provider Console** (`@dispatch/provider`) | <a href="https://assistance-dispatch-provider.vercel.app" target="_blank" rel="noopener noreferrer">assistance-dispatch-provider.vercel.app</a> | Register a unit, go online, and accept/execute live offers |
| **API Docs (OpenAPI / Scalar)** | <a href="https://assistance-dispatch-api.vercel.app/scalar/v1" target="_blank" rel="noopener noreferrer">assistance-dispatch-api.vercel.app/scalar/v1</a> | Interactive OpenAPI reference for the .NET 10 API |
<!-- | **Walkthrough Video (60s)** | <a href="https://your-demo-video-url" target="_blank" rel="noopener noreferrer">Watch Demo</a> | Full dispatch flow: request → expanding radius → atomic accept → live tracking | -->

## Preview

| Insured & Operator App (`:3000`) | Provider Console (`:3001`) |
| :---: | :---: |
| ![Client and Operator Dashboard](https://assets.vncs.codes/projects/assistance-dispatch/demo-preview.webp) | ![Provider Console](https://assets.vncs.codes/projects/assistance-dispatch/provider-preview.webp) |

---

## Engineering Highlights

An Uber-like dispatch system for vehicle roadside assistance where insured drivers request help, eligible nearby providers compete to accept in expanding-radius rounds, and operators intervene when no provider accepts. Built to demonstrate real distributed-systems and domain-modeling patterns in production-style code:

- **Atomic Concurrency Control (Zero Double-Accepts):** Conditional PostgreSQL `UPDATE`s (`WHERE status = 'Searching'` + `WHERE active_request_id IS NULL AND is_available = TRUE AND supported_services @> ARRAY[@serviceType]`) inside an explicit retry-safe transaction. Consistent lock ordering (`assistance_requests` → `providers`) across `Accept`, `Cancel`, `Complete`, and `ReopenSearch` prevents deadlocks — verified under parallel contention with **Testcontainers**.
- **Expanding-Radius Saga & Scheduled Timeouts:** A **MassTransit** state machine (`DispatchStateMachine`) persisted in PostgreSQL with optimistic concurrency (`xmin`) orchestrates search rounds (`5 → 10 → 15 → 20 km`, 60s/round) and a 30-minute arrival timeout via **Quartz.NET**. Stale timeouts are correlated by `(RequestId, RoundNumber)` and safely discarded.
- **Transactional Outbox & Inbox:** EF Core + MassTransit Outbox/Inbox persists domain events atomically alongside state changes (`PublishAndSaveAsync`), preventing dual-write gaps while guaranteeing idempotent consumers, exponential backoff retries (5 attempts, 1s–30s), and Dead-Letter Queues (`_error`).
- **PostGIS Geospatial Search:** Eligible providers are queried directly in PostgreSQL via `ST_DWithin` and ordered by `ST_Distance` on `geography(Point, 4326)`, filtering by availability, active job state, `supported_services` array containment, GPS freshness (last 2 min), and exclusion of already-notified providers.
- **Real-Time SignalR & Dual Next.js Apps:** A strongly typed **SignalR** hub (`/hubs/dispatch`) streams live offers, status updates, operator alerts, and GPS coordinates to a **Turborepo** monorepo with two Next.js 16 + MapLibre GL (`mapcn`) apps:
  - **`@dispatch/client` (`:3000`):** Insured request wizard, address autocomplete, fare estimate, 60fps synced route tracking, history, and Operator Dashboard.
  - **`@dispatch/provider` (`:3001`):** Provider onboarding, online/offline toggle, GPS heartbeats, live offer alerts (accept with ETA / decline), active job execution (`Start` → `Complete`), and history.
- **Flexible Deployment & Built-in Fleet Simulator:** Runs either as a single-process API (embedded workers) or split into API + standalone `DispatchWorker` (`DispatchWorker:External=true`). Includes `ProviderSimulator` (10 realistic São Paulo providers streaming GPS and reacting to RabbitMQ offers) for instant end-to-end demos.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Frontend["Frontend Monorepo (Turborepo + Next.js 16 + MapLibre GL)"]
        ClientApp["@dispatch/client (:3000) — Insured Tracking & Operator Dashboard"]
        ProviderApp["@dispatch/provider (:3001) — Provider Console"]
    end

    subgraph Backend[".NET 10 Backend (Clean Architecture)"]
        Api["AssistanceDispatch.Api (:5000) — Minimal API, Scalar OpenAPI & SignalR Hub"]
        Worker["DispatchWorker (Embedded or Standalone) — MassTransit Saga, Consumers & Quartz"]
        Sim["ProviderSimulator — 10 Simulated Providers & GPS Heartbeats"]
    end

    subgraph Infra["Infrastructure (Docker Compose)"]
        PG[("PostgreSQL 17 + PostGIS 3.5 — Entities, Saga State & Outbox/Inbox")]
        RMQ(("RabbitMQ 4 — Exchanges, Queues & DLQ"))
    end

    ClientApp <-->|"REST + SignalR (/hubs/dispatch)"| Api
    ProviderApp <-->|"REST + SignalR (/hubs/dispatch)"| Api

    Api -->|"EF Core + Atomic SQL + Outbox"| PG
    Worker <-->|"Saga State + PostGIS Geo Queries"| PG
    Worker <-->|"Events, Retries & Scheduled Timeouts"| RMQ
    Api -.->|"Outbox Delivery / Internal Callbacks"| RMQ

    Sim -->|"REST (Register, GPS, Accept/Start/Complete)"| Api
    RMQ -->|"OfferSentEvent"| Sim
```

| Layer | Responsibility |
| :--- | :--- |
| **`Domain`** | Pure aggregates (`AssistanceRequest`, `Provider`), value objects (`Location`, `Money`, `Distance`, `Radius`, `VehicleInfo`), pricing calculator, and state invariants — zero external dependencies. |
| **`Application`** | Use cases, repository/notifier/distance ports (`IDistanceCalculator` w/ Haversine), and integration event contracts. |
| **`Infrastructure`** | EF Core + PostGIS persistence, atomic repositories, MassTransit Saga & consumers, Outbox/Inbox, Quartz scheduling, and configurable tariffs. |
| **`Api`** | Minimal APIs, RFC 7807 `ProblemDetails`, typed SignalR hub, OpenAPI + Scalar docs, IP rate limiting, and `/health` probes. |

---

## Dispatch Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Created: Create()
    Created --> Searching: Confirm()

    Searching --> Accepted: Accept() [atomic DB lock]
    Searching --> NoProviderFound: Max radius exhausted
    Searching --> Cancelled: Cancel()

    Accepted --> InProgress: StartService()
    Accepted --> Searching: ReopenSearch() [arrival timeout / operator]
    Accepted --> Cancelled: Cancel()

    NoProviderFound --> Searching: ReopenSearch() [operator]
    NoProviderFound --> Cancelled: Cancel()

    InProgress --> Completed: Complete() [final price]
    Completed --> [*]
    Cancelled --> [*]
```

1. **Request & Round 1:** `POST /api/requests` computes the estimated fare, confirms the request (`Searching`), and atomically writes `AssistanceRequestCreatedEvent` to the outbox. The saga launches Round 1 (`5 km`) and schedules a 60s timeout.
2. **Offer Broadcast:** `DispatchRoundStartedConsumer` queries PostGIS for eligible nearby providers and publishes `OfferSentEvent` per candidate, delivered via SignalR (`provider:{id}`) and RabbitMQ (`ProviderSimulator`).
3. **Race to Accept:** Exactly one provider wins (`200 OK`; concurrent callers get `409 Conflict`). Declining leaves the offer open for other candidates in the same round.
4. **Radius Expansion & Exhaustion:** On round timeout, the saga advances to the next radius excluding already-notified providers. After the final round, status becomes `NoProviderFound` and alerts the `operators` SignalR group.
5. **Arrival Timeout Recovery:** If the assigned provider fails to start service within 30 minutes, `ProviderArrivalTimeoutConsumer` releases the provider and restarts dispatch excluding them.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | .NET 10, ASP.NET Core Minimal APIs, C#, Clean Architecture, DDD |
| **Database & Geo** | PostgreSQL 17, PostGIS 3.5, Entity Framework Core 10, Npgsql + NetTopologySuite |
| **Messaging & Saga** | RabbitMQ 4, MassTransit 8 (State Machine Saga, EF Core Outbox/Inbox, Retry/DLQ), Quartz.NET |
| **Real-Time & Docs** | ASP.NET Core SignalR (typed hub), OpenAPI + Scalar |
| **Frontend** | Turborepo, pnpm workspaces, Next.js 16, React 19, TypeScript, Tailwind CSS v4, MapLibre GL (`mapcn`), Motion |
| **Testing** | xUnit, Testcontainers (PostgreSQL/PostGIS), MassTransit Test Harness |

---

## Getting Started

**Prerequisites:** [.NET 10 SDK](https://dotnet.microsoft.com/download) • [Node.js 20+](https://nodejs.org/) & [pnpm](https://pnpm.io/) • [Docker](https://www.docker.com/)

```bash
# 1. Clone and install dependencies
git clone https://github.com/viniverses/assistance-dispatch-dotnet.git
cd assistance-dispatch-dotnet
pnpm install
pnpm --dir frontend install
dotnet tool restore --tool-manifest backend/dotnet/dotnet-tools.json

# 2. Start PostgreSQL/PostGIS + RabbitMQ, migrate DB, and run API + Simulator + both web apps
pnpm run dev
```

| Service | Local URL |
| :--- | :--- |
| **Client & Operator App** (`@dispatch/client`) | http://localhost:3000 |
| **Provider Console** (`@dispatch/provider`) | http://localhost:3001 |
| **API & Scalar Docs** | http://localhost:5000 • http://localhost:5000/scalar/v1 |
| **RabbitMQ Management** | http://localhost:15672 (`guest` / `guest`) |

> **Try it out:** Request a `TowTruck` near Av. Paulista in the **Client App** (`:3000`) and watch the **Provider Simulator** accept and execute it live — or open the **Provider Console** (`:3001`), register your own unit, go online nearby, and race the simulator for the offer.

---

## Testing

```bash
# Full backend test suite (Docker required for Testcontainers integration tests)
dotnet test backend/dotnet/AssistanceDispatch.slnx

# Unit tests only (no Docker required)
dotnet test backend/dotnet/tests/AssistanceDispatch.Domain.Tests
dotnet test backend/dotnet/tests/AssistanceDispatch.Application.Tests

# Frontend typecheck, lint, and build
pnpm --dir frontend typecheck && pnpm --dir frontend lint && pnpm --dir frontend build
```

- **Domain & Application Tests:** State invariants, value objects, pricing math, and isolated use-case tests.
- **Integration Tests (Testcontainers PostgreSQL + PostGIS):**
  - `ConcurrentAcceptTests` — 5 concurrent accept requests against real PostgreSQL verifying a single winner and zero orphaned provider assignments.
  - `DispatchSagaTests` — PostgreSQL-persisted round expansion, stale timeout rejection, and arrival timeout recovery.
  - `ProviderGeoSearchTests` — PostGIS `ST_DWithin` radius, service capability, GPS freshness, and excluded-provider filtering.

---

## Technical Reference

<details>
<summary><strong>Repository Structure</strong></summary>

```text
assistance-dispatch-dotnet/
├── docker-compose.yml                        # PostgreSQL + PostGIS 17-3.5 & RabbitMQ 4 Management
├── package.json                              # Root orchestration scripts (dev, migrate, infra)
├── requirements.md                           # Original domain & functional specification (PT-BR)
├── backend/dotnet/
│   ├── AssistanceDispatch.slnx
│   ├── Directory.Packages.props              # Central Package Management
│   ├── src/
│   │   ├── AssistanceDispatch.Domain/        # Aggregates, Value Objects, Pricing, Exceptions
│   │   ├── AssistanceDispatch.Application/   # Use Cases, Interfaces, Messaging Events
│   │   ├── AssistanceDispatch.Infrastructure/# EF Core, PostGIS, Saga, Consumers, Outbox
│   │   └── AssistanceDispatch.Api/           # Minimal APIs, SignalR Hub, Scalar, Health
│   ├── tools/
│   │   ├── DispatchWorker/                   # Optional standalone Saga/Consumer worker host
│   │   └── ProviderSimulator/                # 10-provider São Paulo fleet simulator
│   └── tests/
│       ├── AssistanceDispatch.Domain.Tests/
│       ├── AssistanceDispatch.Application.Tests/
│       └── AssistanceDispatch.Integration.Tests/
└── frontend/
    ├── apps/
    │   ├── client/                           # @dispatch/client (:3000) — Insured & Operator UI
    │   └── provider/                         # @dispatch/provider (:3001) — Provider Console UI
    └── packages/
        ├── ui/                               # @dispatch/ui — Design system & MapLibre (mapcn)
        ├── hooks/                            # @dispatch/hooks — SignalR & 60fps animation hooks
        ├── api/                              # @dispatch/api — Typed HTTP client & DTOs
        └── config/                           # @dispatch/config — Shared ESLint, Prettier & TS
```

</details>

<details>
<summary><strong>Pricing & Service Rules</strong></summary>

Fare formula: `max(MinimumFare, BaseFare + DistanceKm × RatePerKm)` (rounded to 2 decimal places, configurable via `Tariffs` in `appsettings`).

| Service Type | Required Fields | Default Base Fare | Default Rate / km | Default Minimum |
| :--- | :--- | :---: | :---: | :---: |
| `TowTruck` | `Origin`, `VehicleInfo` (plate, model, color) | R$ 60.00 | R$ 6.50 | R$ 95.00 |
| `Flatbed` | `Origin`, `VehicleInfo` (plate, model, color) | R$ 80.00 | R$ 8.00 | R$ 120.00 |
| `Taxi` | `Origin`, `Destination` | R$ 10.00 | R$ 3.50 | R$ 20.00 |

</details>

<details>
<summary><strong>REST API Endpoints & SignalR Hub</strong></summary>

Executable requests: [`AssistanceDispatch.Api.http`](./backend/dotnet/src/AssistanceDispatch.Api/AssistanceDispatch.Api.http) • OpenAPI JSON: `/openapi/v1.json`

| Method | Route | Description |
| :--- | :--- | :--- |
| `POST` | `/api/pricing/estimate` | Estimate fare from service type and coordinates |
| `POST` | `/api/requests` | Create and confirm a request (`Created` → `Searching`) |
| `GET` | `/api/requests` | List requests (`?status=&skip=&take=`) |
| `GET` | `/api/requests/{id}` | Get request details and status |
| `POST` | `/api/requests/{id}/accept` | Atomically accept a request (`409 Conflict` if already taken) |
| `POST` | `/api/requests/{id}/decline` | Decline an offer without closing the round |
| `POST` | `/api/requests/{id}/start` | Start service on site (`Accepted` → `InProgress`) |
| `POST` | `/api/requests/{id}/complete` | Complete service and compute final price |
| `POST` | `/api/requests/{id}/cancel` | Cancel request and release any assigned provider |
| `POST` | `/api/requests/{id}/reopen-search` | Operator action to restart expanding-radius dispatch |
| `POST` | `/api/providers` | Register a new service provider |
| `GET` | `/api/providers` | List online providers with fresh GPS coordinates |
| `GET` | `/api/providers/{id}` | Get provider details |
| `PATCH` | `/api/providers/{id}/availability` | Toggle provider availability (`isAvailable`) |
| `PUT` | `/api/providers/{id}/location` | Update GPS coordinates and broadcast live tracking |
| `GET` | `/health`, `/health/live`, `/health/ready` | Liveness and PostgreSQL readiness health probes |

**SignalR Hub (`/hubs/dispatch`):**
- **Group methods:** `JoinRequestGroup`, `LeaveRequestGroup`, `JoinProviderGroup`, `LeaveProviderGroup`, `JoinOperatorGroup`, `LeaveOperatorGroup`.
- **Server events:** `OfferReceived` (`provider:{id}`), `RequestStatusChanged` (`request:{id}`, `operators`), `ProviderLocationUpdated` (`request:{id}`), `NoProviderFoundAlert` (`operators`).

</details>

<details>
<summary><strong>Configuration Reference & Individual Scripts</strong></summary>

| Variable / Key | Default | Description |
| :--- | :--- | :--- |
| `ConnectionStrings__Default` | `Host=localhost;Port=5432;Database=dispatch;...` | PostgreSQL + PostGIS connection string |
| `ConnectionStrings__RabbitMq` | `amqp://guest:guest@localhost:5672` | RabbitMQ broker URI |
| `Dispatch__RoundRadiiKm` | `[5, 10, 15, 20]` | Expanding search radii (km) per round |
| `Dispatch__RoundTimeoutSeconds` | `60` | Wait time before advancing to the next round |
| `Dispatch__ArrivalTimeoutMinutes` | `30` | Max time for accepted provider to start service |
| `Dispatch__MaxLocationAgeMinutes` | `2` | Maximum GPS age for provider eligibility |
| `DispatchWorker__External` | `false` | Disables embedded workers in API and enables internal worker callbacks |
| `DispatchWorker__Token` | — | Shared secret header for external `DispatchWorker` → API callbacks |
| `Frontend__Origins` | `http://localhost:3000,http://localhost:3001` | Comma-separated allowed CORS origins |
| `NEXT_PUBLIC_API_URL` | `http://localhost:5000` | Backend API URL used by both Next.js apps |

```bash
pnpm run infra:up            # Start Postgres/PostGIS + RabbitMQ only
pnpm run infra:down          # Stop containers
pnpm run db:migrate          # Apply EF Core migrations
pnpm run dev:api             # Run .NET API with watch mode
pnpm run dev:simulator       # Run ProviderSimulator
pnpm --dir frontend dev      # Run both Next.js apps via Turborepo
```

</details>

---

## Further Reading

- [`requirements.md`](./requirements.md) — Functional requirements, business rules (`RN-01`–`RN-08`), and domain specification (PT-BR).
- [`frontend/README.md`](./frontend/README.md) — Turborepo workspace layout and frontend scripts.
