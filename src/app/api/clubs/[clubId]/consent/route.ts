/**
 * GET  /api/clubs/[clubId]/consent
 * PATCH /api/clubs/[clubId]/consent
 *
 * Own consent settings only. Athletes control what coaches can see.
 * Defaults: performance data shared, contact/health data not.
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';

async function getMyMembership(personId: string, clubId: string) {
  return prisma.clubMembership.findUnique({
    where: { personId_clubId: { personId, clubId } },
  });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const membership = await getMyMembership(session.user.personId, params.clubId);
  if (!membership || membership.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Not an active member of this club' }, { status: 403 });
  }

  const consent = await prisma.consentSettings.findUnique({
    where: { membershipId: membership.id },
  });

  // Return defaults if no record exists yet
  return NextResponse.json(
    consent ?? {
      shareRaceHistory: true,
      shareTrainingData: true,
      sharePersonalBests: true,
      shareContactInfo: false,
      shareHealthData: false,
    },
  );
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { clubId: string } },
) {
  const session = await getSession();
  if (!session?.user?.personId) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const membership = await getMyMembership(session.user.personId, params.clubId);
  if (!membership || membership.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Not an active member of this club' }, { status: 403 });
  }

  const body = await request.json();
  const {
    shareRaceHistory,
    shareTrainingData,
    sharePersonalBests,
    shareContactInfo,
    shareHealthData,
  } = body;

  // Only update fields that were explicitly provided
  const updateData: Record<string, boolean> = {};
  if (typeof shareRaceHistory === 'boolean') updateData.shareRaceHistory = shareRaceHistory;
  if (typeof shareTrainingData === 'boolean') updateData.shareTrainingData = shareTrainingData;
  if (typeof sharePersonalBests === 'boolean') updateData.sharePersonalBests = sharePersonalBests;
  if (typeof shareContactInfo === 'boolean') updateData.shareContactInfo = shareContactInfo;
  if (typeof shareHealthData === 'boolean') updateData.shareHealthData = shareHealthData;

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
  }

  const consent = await prisma.consentSettings.upsert({
    where: { membershipId: membership.id },
    create: { membershipId: membership.id, ...updateData },
    update: updateData,
  });

  return NextResponse.json(consent);
}
