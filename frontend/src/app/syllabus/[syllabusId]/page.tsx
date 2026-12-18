'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { SyllabusWorkspacePanel } from '@/components/SyllabusWorkspacePanel';

export default function SyllabusWorkspacePage() {
  const params = useParams<{ syllabusId: string }>();
  return (
    <AppShell requiredRole="student">
      <SyllabusWorkspacePanel syllabusId={params.syllabusId} showBackLink />
    </AppShell>
  );
}
