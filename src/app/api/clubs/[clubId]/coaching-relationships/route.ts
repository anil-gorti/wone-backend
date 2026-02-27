/**
 * GET  /api/clubs/[clubId]/coaching-relationships
 * POST /api/clubs/[clubId]/coaching-relationships
 *
 * GET scope:
 *   - admin/owner: all relationships in club
 *   - coach: only their own relationships (grouped by cohort)
 *
 * POST: Assign a coach to an athlete. Admin/owner only.
 * Body: { coachMembershipId, athleteMembershipId, cohortLabel? }
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { resolvePermission } from '@/lib/permission-resolver';
import { createCoachingRelationship, getCoachAthletes } from '@/lib/relationship-service';

export async function GET(
  _request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const perm = await resolvePermission(
    session.user.personId,
    params.clubId,
    'view_club_analytics',
  );

  if (!perm.allowed) {
    return NextResponse.json({ error: 'Action not available' }, { status: 403 });
  }

  const myMembership = await prisma.clubMembership.findUnique({
    where: { personId_clubId: { personId: session.user.personId, clubId: params.clubId } },
  });

  if (!myMembership) {
    return NextResponse.json({ error: 'Not a member of this club' }, { status: 403 });
  }

  if (perm.scope === 'active_relationship') {
    // Coach view: own athletes grouped by cohort
    const result = await getCoachAthletes(myMembership.id, params.clubId);
    return NextResponse.json(result);
  }

  if (perm.scope === 'club' || perm.scope === 'club_aggregate') {
    // Admin/owner view: all active relationships in the club
    const relationships = await prisma.coachingRelationship.findMany({
      where: { clubId: params.clubId, status: 'ACTIVE' },
      include: {
        coach: { include: { person: { select: { fullName: true, avatarUrl: true } } } },
        athlete: { include: { person: { select: { fullName: true, avatarUrl: true } } } },
      },
      orderBy: [{ cohortLabel: 'asc' }, { startedAt: 'asc' }],
    });

    return NextResponse.json({ total: relationships.length, relationships });
  }

  return NextResponse.json({ relationships: [], total: 0 });
}

export async function POST(
  request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const perm = await resolvePermission(
    session.user.personId,
    params.clubId,
    'assign_coach_to_athlete',
  );

  if (!perm.allowed) {
    return NextResponse.json({ error: 'Action not available' }, { status: 403 });
  }

  const body = await request.json();
  const { coachMembershipId, athleteMembershipId, cohortLabel } = body;

  if (!coachMembershipId || !athleteMembershipId) {
    return NextResponse.json(
      { error: 'coachMembershipId and athleteMembershipId are required' },
      { status: 400 },
    );
  }

  try {
    const relationship = await createCoachingRelationship({
      coachMembershipId,
      athleteMembershipId,
      clubId: params.clubId,
      cohortLabel,
    });

    return NextResponse.json(relationship, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
