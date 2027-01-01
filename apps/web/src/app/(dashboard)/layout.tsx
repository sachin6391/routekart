'use client';

import { Bike, LogOut } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/providers/auth-provider';

function FullPageSkeleton() {
  return (
    <div className="flex min-h-dvh" aria-busy="true" aria-label="Loading">
      <div className="hidden w-60 border-r p-4 md:block">
        <Skeleton className="mb-6 h-6 w-32" />
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="mb-2 h-8 w-full" />
        ))}
      </div>
      <div className="flex-1 p-6">
        <Skeleton className="mb-6 h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    </div>
  );
}

function RiderNotice({ onLogout }: { onLogout: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <Bike className="size-12 text-muted-foreground" aria-hidden />
      <h1 className="text-xl font-semibold">This dashboard is for shop owners and dispatchers</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Riders use the RouteKart rider app to see and update their deliveries.
      </p>
      <Button variant="outline" onClick={onLogout}>
        <LogOut /> Log out
      </Button>
    </main>
  );
}

/** Everything in here needs a logged-in owner or dispatcher. */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  const { state, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (state.status === 'unauthenticated')
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [state.status, router, pathname]);

  if (state.status !== 'authenticated') return <FullPageSkeleton />;
  if (state.user.role === 'rider') return <RiderNotice onLogout={() => void logout()} />;
  return <AppShell>{children}</AppShell>;
}
