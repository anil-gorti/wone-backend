/**
 * GET  /api/clubs/[clubId]/athletes/[membershipId]/notes
 * POST /api/clubs/[clubId]/athletes/[membershipId]/notes
 *
 * GET scoping:
 *   - athlete (own): sees notes with visibility COACH_AND_ATHLETE or ATHLETE_ONLY
 *   - coach (active_relationship): sees notes with visibility COACH_AND_ATHLETE or COACHES_ONLY
 *   - admin/owner (club): sees all notes
 *
 * POST: Coach or admin creates a note about an athlete.
 * Body: { content, noteType?, visibility?, raceId? }
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { resolvePermission } from '@/lib/permission-resolver';

export async function GET(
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
    'view_coaching_notes',
    params.membershipId,
  );

  // Athletes can view their own notes ('own' scope)
  const myMembership = await prisma.clubMembership.findUnique({
    where: { personId_clubId: { personId: session.user.personId, clubId: params.clubId } },
  });

  const isOwnNotes = myMembership?.id === params.membershipId;

  if (!perm.allowed && !isOwnNotes) {
    return NextResponse.json({ error: 'Action not available' }, { status: 403 });
  }

  // Build visibility filter based on who is asking
  let visibilityFilter: string[] = ['COACH_AND_ATHLETE', 'COACHES_ONLY', 'ATHLETE_ONLY'];

  if (perm.scope === 'own' || isOwnNotes) {
    visibilityFilter = ['COACH_AND_ATHLETE', 'ATHLETE_ONLY'];
  } else if (perm.scope === 'active_relationship') {
    visibilityFilter = ['COACH_AND_ATHLETE', 'COACHES_ONLY'];
  }
  // 'club' scope: all visibility levels

  const notes = await prisma.coachingNote.findMany({
    where: {
      athleteMembershipId: params.membershipId,
      clubId: params.clubId,
      deletedAt: null,
      visibility: { in: visibilityFilter as any },
    },
    include: {
      author: {
        include: { person: { select: { fullName: true, avatarUrl: true } } },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({
    notes: notes.map((n) => ({
      id: n.id,
      content: n.content,
      noteType: n.noteType,
      visibility: n.visibility,
      raceId: n.raceId,
      author: {
        membershipId: n.authorMembershipId,
        fullName: n.author.person.fullName,
        avatarUrl: n.author.person.avatarUrl,
      },
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    })),
    total: notes.length,
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: { clubId: string; membershipId: string } },
) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const perm = await resolvePermission(
    session.user.personId,
    params.clubId,
    'add_coaching_notes',
    params.membershipId,
  );

  if (!perm.allowed) {
    return NextResponse.json({ error: 'Action not available' }, { status: 403 });
  }

  const body = await request.json();
  const { content, noteType = 'GENERAL', visibility = 'COACH_AND_ATHLETE', raceId } = body;

  if (!content || typeof content !== 'string' || content.trim().length === 0) {
    return NextResponse.json({ error: 'content is required' }, { status: 400 });
  }

  const validNoteTypes = ['OBSERVATION', 'FEEDBACK', 'GOAL', 'GENERAL'];
  const validVisibilities = ['COACH_AND_ATHLETE', 'ATHLETE_ONLY', 'COACHES_ONLY'];

  if (!validNoteTypes.includes(noteType)) {
    return NextResponse.json(
      { error: `noteType must be one of: ${validNoteTypes.join(', ')}` },
      { status: 400 },
    );
  }

  if (!validVisibilities.includes(visibility)) {
    return NextResponse.json(
      { error: `visibility must be one of: ${validVisibilities.join(', ')}` },
      { status: 400 },
    );
  }

  const myMembership = await prisma.clubMembership.findUnique({
    where: { personId_clubId: { personId: session.user.personId, clubId: params.clubId } },
  });

  if (!myMembership) {
    return NextResponse.json({ error: 'Membership not found' }, { status: 404 });
  }

  const note = await prisma.coachingNote.create({
    data: {
      authorMembershipId: myMembership.id,
      athleteMembershipId: params.membershipId,
      clubId: params.clubId,
      content: content.trim(),
      noteType,
      visibility,
      raceId,
    },
    include: {
      author: { include: { person: { select: { fullName: true } } } },
    },
  });

  // Nudge the athlete when a note is added (if visible to them)
  if (visibility === 'COACH_AND_ATHLETE') {
    await prisma.systemNudge.create({
      data: {
        clubId: params.clubId,
        recipientMembershipId: params.membershipId,
        triggerType: 'COACHING_NOTE_ADDED',
        triggerEntityId: note.id,
        triggerEntityType: 'coaching_note',
        title: 'New coaching note',
        body: `${note.author.person.fullName} added a note`,
      },
    });
  }

  return NextResponse.json(
    {
      id: note.id,
      content: note.content,
      noteType: note.noteType,
      visibility: note.visibility,
      createdAt: note.createdAt,
    },
    { status: 201 },
  );
}
