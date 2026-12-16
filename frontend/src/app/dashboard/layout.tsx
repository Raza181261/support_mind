import type { ReactNode } from 'react';
import { AuthGate } from '@/features/auth/AuthGate';
import { DashboardShell } from '@/features/dashboard/DashboardShell';
import { RealtimeBridge } from '@/features/realtime/RealtimeBridge';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGate>
      <RealtimeBridge />
      <DashboardShell>{children}</DashboardShell>
    </AuthGate>
  );
}