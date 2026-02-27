/**
 * PATCH /api/clubs/[clubId]/coaching-relationships/[id]/transfer
 * Transfer an athlete to a new coach atomically.
 * Ends the current relationship (TRANSFERRED), creates a new one.
 * Sends nudges to athlete, old coach, and new coach.
 *
 * Body: { newCoachMembershipId: string, newCohortLabel?: string }
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { resolvePermission } from '@/lib/permission-resolver';
import { transferAthleteToCohort } from '@/lib/relationship-service';

export async function PATCH(
  request: NextRequest,
  { params }: { params: { clubId: string; id: string } },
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

  // Verify the relationship belongs to this club
  const relationship = await prisma.coachingRelationship.findFirst({
    where: { id: params.id, clubId: params.clubId, status: 'ACTIVE' },
  });

  if (!relationship) {
    return NextResponse.json(
      { error: 'Active coaching relationship not found' },
      { status: 404 },
    );
  }

  const body = await request.json();
  const { newCoachMembershipId, newCohortLabel } = body;

  if (!newCoachMembershipId) {
    return NextResponse.json({ error: 'newCoachMembershipId is required' }, { status: 400 });
  }

  try {
    const newRelationship = await transferAthleteToCohort({
      athleteMembershipId: relationship.athleteMembershipId,
      newCoachMembershipId,
      clubId: params.clubId,
      newCohortLabel,
    });

    return NextResponse.json(newRelationship);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
