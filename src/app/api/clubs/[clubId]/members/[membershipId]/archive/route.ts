/**
 * PATCH /api/clubs/[clubId]/members/[membershipId]/archive
 * Deactivate a membership. Calls the lifecycle hook which:
 *   - Auto-completes all their coaching relationships
 *   - Generates nudges for affected parties
 *   - BLOCKS if the member is the owner (must transfer first)
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { resolvePermission } from '@/lib/permission-resolver';
import { onMembershipDeactivated } from '@/lib/relationship-service';

export async function PATCH(
  _request: NextRequest,
  { params }: { params: { clubId: string; membershipId: string } },
) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const perm = await resolvePermission(
    session.user.personId,
    params.clubId,
    'archive_member',
  );

  if (!perm.allowed) {
    return NextResponse.json({ error: 'Action not available' }, { status: 403 });
  }

  try {
    await onMembershipDeactivated(params.membershipId);
    return NextResponse.json({ success: true, membershipId: params.membershipId });
  } catch (error: any) {
    // Known lifecycle errors (e.g., trying to archive owner)
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
