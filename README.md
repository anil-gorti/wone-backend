# Club Coaching API

A production-grade REST API for sports clubs — handling members, coaches, athletes, coaching relationships, consent settings, and structured communication. Built with **Next.js 14 App Router**, **PostgreSQL + Prisma**, and **NextAuth.js**.

> **Not a social feed.** This is coordination infrastructure. Stickiness comes from operational dependency, not engagement metrics.

---

## What This Solves

Sports clubs typically manage three complex problems simultaneously:

1. **Identity vs. Membership** — a person is portable; their roles are club-scoped
2. **Relationship-gated access** — a coach should only see an athlete's data if there's an active coaching relationship, not just because they're in the same club
3. **Consent without a UI** — athletes control what coaches can see; defaults are opinionated and safe

This API models all three cleanly, with every permission flowing through a single `resolvePermission()` function.

---

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router, API-only) |
| Database | PostgreSQL |
| ORM | Prisma |
| Auth | NextAuth.js (Google OAuth + dev credentials) |
| Language | TypeScript |

---

## Architecture

### Identity vs. Membership

A `Person` exists once and is portable. Their roles and relationships are scoped per club via `ClubMembership`. Someone can be a coach in one club and an athlete in another.

### Permission Model

Four roles with strict inheritance: `owner > admin > coach > athlete`. Every member implicitly has athlete permissions.

All permission checks flow through a single function — `resolvePermission()` in `src/lib/permission-resolver.ts`. No route hardcodes its own checks.

```ts
// Every route handler follows this pattern:
const perm = await resolvePermission(
  session.user.personId,
  params.clubId,
  'view_athlete_race_history',
  params.membershipId, // optional target
);
if (!perm.allowed) return NextResponse.json({ error: 'Action not available' }, { status: 403 });
// perm.scope tells you what data level to return
```

### Coaching Relationships

A coach's access to athlete data is gated by an **active `CoachingRelationship`**, not group membership.

- One active relationship per athlete per club (enforced at DB level)
- When a coach leaves, all their relationships auto-complete
- When an athlete is transferred, the old relationship closes and a new one opens — atomically
- Coaches retain read-only access to notes they authored after a relationship ends

### Consent

Athletes control what coaches can see via `ConsentSettings`.

- Performance data: shared by default
- Contact and health data: not shared by default
- Admin/owner bypass consent for operational data but **never** for health data

---

## API Reference

### Clubs & Members

| Method | Route | Description |
|---|---|---|
| `POST` | `/api/clubs` | Create club (creator becomes owner) |
| `GET` | `/api/clubs/[clubId]` | Club details |
| `GET` | `/api/clubs/[clubId]/members` | List members (scoped by caller role) |
| `POST` | `/api/clubs/[clubId]/invites` | Invite member (find-or-create Person) |
| `PATCH` | `/api/clubs/[clubId]/members/[id]/roles` | Update member roles |
| `PATCH` | `/api/clubs/[clubId]/members/[id]/archive` | Archive member |

### Coaching Relationships

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/clubs/[clubId]/coaching-relationships` | List relationships (admin=all, coach=own) |
| `POST` | `/api/clubs/[clubId]/coaching-relationships` | Assign coach to athlete |
| `PATCH` | `/api/clubs/[clubId]/coaching-relationships/[id]/transfer` | Transfer athlete to new coach |
| `PATCH` | `/api/clubs/[clubId]/coaching-relationships/[id]/end` | End relationship |

### Coaching Notes

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/clubs/[clubId]/athletes/[id]/notes` | View notes (scoped by role + consent) |
| `POST` | `/api/clubs/[clubId]/athletes/[id]/notes` | Add note (requires active relationship) |

### Consent & Profile

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/clubs/[clubId]/consent` | Get own consent settings |
| `PATCH` | `/api/clubs/[clubId]/consent` | Update own consent settings |
| `GET` | `/api/persons/me` | Own profile |
| `PATCH` | `/api/persons/me` | Update own profile |

All routes return `401` if unauthenticated, `403` if the caller's role does not permit the action.

---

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
DATABASE_URL="postgresql://USER:PASSWORD@host:5432/club_coaching"
NEXTAUTH_URL="http://localhost:3001"
NEXTAUTH_SECRET="your-secret"

# Optional: Google OAuth
GOOGLE_CLIENT_ID="your-google-client-id"
GOOGLE_CLIENT_SECRET="your-google-client-secret"
```

> No Postgres locally? Get a free database in 30 seconds at [neon.tech](https://neon.tech/) and paste the connection string as your `DATABASE_URL`.

### 3. Run the database migration

> ⚠️ **Required before starting the server.** Creates all tables.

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

In development, use the **Dev Email** form — enter any email and name. It creates or finds the `Person` record automatically. No Google credentials needed locally.

---

## Key Files

```
prisma/schema.prisma              # Full database schema
src/lib/permissions.ts            # Role hierarchy + permission matrix (single source of truth)
src/lib/permission-resolver.ts    # resolvePermission() — called by every route
src/lib/relationship-service.ts   # Coaching relationship CRUD + lifecycle hooks
src/lib/auth.ts                   # NextAuth config
src/lib/prisma.ts                 # Prisma singleton
```

---

## Other Commands

```bash
npm run db:studio     # Open Prisma Studio (visual DB browser)
npm run db:generate   # Regenerate Prisma client after schema changes
npm run build         # Production build
```

---

## Design Decisions

**Why not a social platform?**
Social features require content moderation, engagement loops, and network effects. Coordination infrastructure is simpler: it just needs to reflect real-world club operations accurately.

**Why relationship-gated access instead of group membership?**
Group membership is coarse. A coach temporarily covering another coach's athletes shouldn't permanently gain access to all their data. Explicit relationships are auditable and reversible.

**Why a single `resolvePermission()` function?**
Scattered permission checks are the #1 source of privilege escalation bugs. Centralizing them means you can audit the entire permission surface in one file.

---

## Roadmap

- [x] **Phase 1** — Clubs, members, coaching relationships, notes, consent, person profile
- [ ] **Phase 2** — Announcements, SystemNudges display endpoints, DataOverride audit trail, consent UI, full Google OAuth
- [ ] **Phase 3** — Test suite (permission resolver, relationship lifecycle, cross-club data isolation)

---

## License

MIT
