/**
 * POST /api/clubs
 * Create a new club. Creator automatically becomes the OWNER member
 * with ConsentSettings initialized to defaults.
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const body = await request.json();
  const { name, slug, description, city, sportTypes } = body;

  if (!name || !slug || !city || !sportTypes?.length) {
    return NextResponse.json(
      { error: 'name, slug, city, and sportTypes are required' },
      { status: 400 },
    );
  }

  // Slug must be lowercase alphanumeric + hyphens
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return NextResponse.json(
      { error: 'slug must be lowercase alphanumeric with hyphens only' },
      { status: 400 },
    );
  }

  try {
    // Create club + owner membership + consent settings in one transaction
    const result = await prisma.$transaction(async (tx) => {
      const club = await tx.club.create({
        data: {
          name,
          slug,
          description,
          city,
          sportTypes,
          createdBy: session.user.personId,
        },
      });

      const membership = await tx.clubMembership.create({
        data: {
          personId: session.user.personId,
          clubId: club.id,
          roles: ['OWNER'],
        },
      });

      await tx.consentSettings.create({
        data: { membershipId: membership.id },
      });

      return { club, membership };
    });

    return NextResponse.json(result.club, { status: 201 });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json({ error: 'A club with this slug already exists' }, { status: 409 });
    }
    throw error;
  }
}
