# CLAUDE.md - WONE Backend Implementation Guide

## Project Context

WONE is coordination infrastructure for India's endurance sports ecosystem. It serves as the coordination graph where clubs, athletes, and coaches reflect ecosystem events (races, training, cohort changes) to stay synchronized.

This is NOT a social network or profile platform. Stickiness comes from coordination dependency, not engagement metrics.

## Tech Stack

- **Framework:** Next.js 14 with App Router
- **Database:** PostgreSQL
- **ORM:** Prisma
- **Auth:** NextAuth.js (Google OAuth)
- **Language:** TypeScript

## Architecture Principles

1. **Identity is portable, membership is contextual.** A Person exists once. Their roles and relationships are scoped to a specific Club via ClubMembership.

2. **Relationships are the permission boundary.** A coach's access to athlete data is determined by an active CoachingRelationship, not by group assignment. The query `checkActiveCoachingRelationship(coachMembershipId, athleteMembershipId, clubId)` is the single function that every coach-scoped permission resolves through.

3. **Permissions are felt, not read.** The backend enforces a precise permission matrix. The frontend never surfaces it. UI renders consequences of permissions (showing/hiding actions), never the permissions themselves.

4. **Communication is coordination, not messaging.** Three primitives only:
   - CoachingNotes (tied to an athlete, optionally to a race)
   - Announcements (scoped by role/relationship)
   - SystemNudges (background-generated, triggered by coordination events)

## Key Files

```
prisma/schema.prisma                            # Full database schema
src/lib/permissions.ts                          # Role hierarchy, permission matrix (single source of truth)
src/lib/permission-resolver.ts                  # resolvePermission() function + App Router helpers
src/lib/relationship-service.ts                 # Coaching relationship CRUD + lifecycle hooks
src/lib/auth.ts                                 # NextAuth config (Google OAuth)
src/lib/prisma.ts                               # Prisma singleton
```

## API Routes (Phase 1)

```
POST   /api/clubs                                       # Create club (owner gets membership + consent defaults)
GET    /api/clubs/[clubId]                              # Get club details

GET    /api/clubs/[clubId]/members                      # List members (scoped by role)
POST   /api/clubs/[clubId]/invites                      # Invite member (find-or-create Person)
PATCH  /api/clubs/[clubId]/members/[membershipId]/roles     # Update member roles
PATCH  /api/clubs/[clubId]/members/[membershipId]/archive   # Archive member (calls lifecycle hook)

GET    /api/clubs/[clubId]/coaching-relationships        # List relationships (admin=all, coach=own)
POST   /api/clubs/[clubId]/coaching-relationships        # Create coaching relationship
PATCH  /api/clubs/[clubId]/coaching-relationships/[id]/transfer  # Transfer athlete to new coach
PATCH  /api/clubs/[clubId]/coaching-relationships/[id]/end       # End relationship

GET    /api/clubs/[clubId]/athletes/[membershipId]/notes  # View notes (scoped by role + consent)
POST   /api/clubs/[clubId]/athletes/[membershipId]/notes  # Create note (coach needs active relationship)

GET    /api/clubs/[clubId]/consent                       # Own consent settings
PATCH  /api/clubs/[clubId]/consent                       # Update own consent settings

GET    /api/persons/me                                   # Own profile
PATCH  /api/persons/me                                   # Update own profile
```

## Implementation Notes

### Roles
Four roles with strict inheritance: `owner > admin > coach > athlete`. Every member implicitly has athlete permissions. Roles are stored as an array on ClubMembership, allowing multiple roles per person per club.

### Permission Resolution
Every API endpoint calls `resolvePermission()` from `src/lib/permission-resolver.ts`. The permission matrix is the single source of truth in `permissions.ts`. Do not hardcode permission checks per route.

### App Router Permission Pattern
```typescript
// In any route handler:
const session = await getServerSession(authOptions);
if (!session?.user?.personId) {
  return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
}

const perm = await resolvePermission(
  session.user.personId,
  params.clubId,
  'view_athlete_race_history',
  params.membershipId, // optional target athlete
);

if (!perm.allowed) {
  return NextResponse.json({ error: 'Action not available' }, { status: 403 });
}
// perm.scope tells you what data level to return
```

### Coaching Relationships
- One active relationship per athlete per club (enforced by unique constraint)
- Cohort labels are display tags, not structural entities
- When relationships end, coaches retain read-only access to notes they authored
- Lifecycle hooks auto-cascade when memberships deactivate

### Consent Settings
- Created with sensible defaults matching Indian club trust norms
- Performance data shared by default, contact/health data not
- Coach permissions are capability + consent (both must be true)
- Admin/owner bypass consent for operational data but NOT health data

## Phase 1 Scope

Build these tables and services first:
- Person, Club, ClubMembership (with roles)
- CoachingRelationship (with lifecycle hooks)
- ConsentSettings (with defaults, no modification UI yet)
- CoachingNote (create + view)
- Permission middleware on all API routes

Phase 2 adds: Announcements, SystemNudges, DataOverride audit trail, consent UI.

## Testing Priority

1. Permission resolver with all role/action combinations
2. Coaching relationship lifecycle (create, transfer, deactivate)
3. Cross-club data isolation (person in Club A can't see Club B data)
4. Consent enforcement on coach-scoped queries
