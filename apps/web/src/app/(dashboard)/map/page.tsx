import { Map } from 'lucide-react';
import { PageHeader } from '@/components/app-shell';

export default function MapPage() {
  return (
    <>
      <PageHeader title="Map" description="Live rider locations and order pins." />
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-6 py-20 text-center">
        <Map className="size-10 text-muted-foreground" aria-hidden />
        <p className="font-medium">Coming soon</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          You will see your riders moving on a map and where each order needs to go.
        </p>
      </div>
    </>
  );
}
