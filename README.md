# WONE Backend API Server

Coordination infrastructure for India's endurance sports ecosystem. Clubs, coaches, and athletes stay synchronized through a structured permission and relationship model — not a social feed.

## Stack

- **Next.js 14** (App Router, API-only)
- **PostgreSQL** + **Prisma**
- **NextAuth.js** (Google OAuth + dev credentials)
- **TypeScript**

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Set up environment

```bash
cp .env.example .env
```

Fill in your `.env`:

```env
DATABASE_URL="postgresql://USER:PASSWORD@host:5432/wone_backend"
NEXTAUTH_URL="http://localhost:3001"
NEXTAUTH_SECRET="your-secret"
```

> No Postgres locally? Get a free database in 30 seconds at [neon.tech](https://neon.tech) — paste the connection string as your `DATABASE_URL`.

### 3. Run the database migration

> ⚠️ **Required before starting the server.** This creates all tables in your database.

```bash
npx prisma migrate dev --name init
```

### 4. Start the dev server

```bash
npm run dev
```

Server runs at **http://localhost:3001**

### 5. Sign in

Navigate to **http://localhost:3001/api/auth/signin**

In development, use the **Dev Email** form — enter any email and name. It creates or finds the `Person` record automatically. No Google credentials needed.

---

## API Routes (Phase 1)

| Method | Route | Description |
|--------|-------|-------------|
| `POST` | `/api/clubs` | Create club |
| `GET` | `/api/clubs/[clubId]` | Club details |
| `GET` | `/api/clubs/[clubId]/members` | List members (scoped by role) |
| `POST` | `/api/clubs/[clubId]/invites` | Invite member |
| `PATCH` | `/api/clubs/[clubId]/members/[id]/roles` | Update member roles |
| `PATCH` | `/api/clubs/[clubId]/members/[id]/archive` | Archive member |
| `GET` | `/api/clubs/[clubId]/coaching-relationships` | List relationships |
| `POST` | `/api/clubs/[clubId]/coaching-relationships` | Assign coach to athlete |
| `PATCH` | `/api/clubs/[clubId]/coaching-relationships/[id]/transfer` | Transfer athlete to new coach |
| `PATCH` | `/api/clubs/[clubId]/coaching-relationships/[id]/end` | End relationship |
| `GET` | `/api/clubs/[clubId]/athletes/[id]/notes` | View coaching notes |
| `POST` | `/api/clubs/[clubId]/athletes/[id]/notes` | Add coaching note |
| `GET` | `/api/clubs/[clubId]/consent` | Get own consent settings |
| `PATCH` | `/api/clubs/[clubId]/consent` | Update own consent settings |
| `GET` | `/api/persons/me` | Own profile |
| `PATCH` | `/api/persons/me` | Update own profile |

All routes return `401` if unauthenticated, `403` if the action is not permitted for the caller's role.

---

## Architecture

### Identity vs Membership

A `Person` exists once and is portable. Their roles and relationships are scoped per club via `ClubMembership`. Someone can be a coach in one club and an athlete in another.

### Permission Model

Four roles with strict inheritance: `owner > admin > coach > athlete`. Every member implicitly has athlete permissions.

All permission checks flow through a single function — `resolvePermission()` in `src/lib/permission-resolver.ts`. No route hardcodes its own checks.

### Coaching Relationships

A coach's access to athlete data is gated by an **active `CoachingRelationship`**, not group membership. One active relationship per athlete per club (enforced at DB level).

When a coach leaves, all their relationships auto-complete. When an athlete is transferred, the old relationship closes and a new one opens — atomically.

### Consent

Athletes control what coaches can see via `ConsentSettings`. Defaults match Indian club trust norms: performance data shared, contact and health data not. Admin/owner bypass consent for operational data but never for health data.

---

## Key Files

```
prisma/schema.prisma               Database schema
src/lib/permissions.ts             Role hierarchy + permission matrix
src/lib/permission-resolver.ts     resolvePermission() — called by every route
src/lib/relationship-service.ts    Coaching relationship CRUD + lifecycle hooks
src/lib/auth.ts                    NextAuth config
src/lib/prisma.ts                  Prisma singleton
```

---

## Other Commands

```bash
npm run db:studio      # Open Prisma Studio (visual DB browser)
npm run db:generate    # Regenerate Prisma client after schema changes
npm run build          # Production build
```

---

## Roadmap

**Phase 1** (done): Clubs, members, coaching relationships, notes, consent, person profile

**Phase 2**: Announcements, SystemNudges display endpoints, DataOverride audit trail, consent UI, Google OAuth
