/**
 * GET  /api/persons/me
 * PATCH /api/persons/me
 *
 * Own profile. Person identity is portable across all clubs.
 * PATCH: update fullName, phone, avatarUrl only.
 * stravaId, gmailConnected managed by OAuth flows (not here).
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';

export async function GET(_request: NextRequest) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const person = await prisma.person.findUnique({
    where: { id: session.user.personId },
    include: {
      memberships: {
        where: { status: 'ACTIVE' },
        include: {
          club: {
            select: { id: true, name: true, slug: true, city: true },
          },
        },
      },
    },
  });

  if (!person || person.deletedAt) {
    return NextResponse.json({ error: 'Person not found' }, { status: 404 });
  }

  return NextResponse.json({
    id: person.id,
    fullName: person.fullName,
    email: person.email,
    phone: person.phone,
    avatarUrl: person.avatarUrl,
    stravaId: person.stravaId,
    gmailConnected: person.gmailConnected,
    clubs: person.memberships.map((m) => ({
      membershipId: m.id,
      clubId: m.club.id,
      clubName: m.club.name,
      clubSlug: m.club.slug,
      city: m.club.city,
      roles: m.roles,
      displayRole: m.displayRole,
      joinedAt: m.joinedAt,
    })),
    createdAt: person.createdAt,
  });
}

export async function PATCH(request: NextRequest) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const body = await request.json();
  const { fullName, phone, avatarUrl } = body;

  const updateData: Record<string, string | null> = {};
  if (typeof fullName === 'string' && fullName.trim()) {
    updateData.fullName = fullName.trim();
  }
  if (typeof phone === 'string') {
    updateData.phone = phone.trim() || null;
  }
  if (typeof avatarUrl === 'string') {
    updateData.avatarUrl = avatarUrl.trim() || null;
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
  }

  try {
    const updated = await prisma.person.update({
      where: { id: session.user.personId },
      data: updateData,
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        avatarUrl: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json({ error: 'Phone number already in use' }, { status: 409 });
    }
    throw error;
  }
}
