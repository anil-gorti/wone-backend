/**
 * PATCH /api/clubs/[clubId]/coaching-relationships/[id]/end
 * End a coaching relationship (status → COMPLETED).
 * Coach retains read-only access to their authored notes.
 * Nudges sent to both parties.
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { resolvePermission } from '@/lib/permission-resolver';
import { endCoachingRelationship } from '@/lib/relationship-service';

export async function PATCH(
  _request: NextRequest,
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

  const relationship = await prisma.coachingRelationship.findFirst({
    where: { id: params.id, clubId: params.clubId, status: 'ACTIVE' },
  });

  if (!relationship) {
    return NextResponse.json(
      { error: 'Active coaching relationship not found' },
      { status: 404 },
    );
  }

  try {
    const ended = await endCoachingRelationship(params.id);
    return NextResponse.json({
      id: ended.id,
      status: ended.status,
      endedAt: ended.endedAt,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
