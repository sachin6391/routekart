'use client';

import { PageHeader } from '@/components/app-shell';
import { AssignmentSettings } from '@/components/settings/assignment-settings';
import { CustomerPageCard } from '@/components/settings/customer-page-card';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useCurrentUser } from '@/providers/auth-provider';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm sm:col-span-2">{value}</dd>
    </div>
  );
}

export default function SettingsPage() {
  const { user, business } = useCurrentUser();
  const [lng, lat] = business.location.coordinates;

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your shop, your account and how orders are assigned."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Shop</CardTitle>
            <CardDescription>Details your riders and customers see.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <Row label="Name" value={business.name} />
              <Row label="Shop ID" value={business.slug} />
              <Row label="Phone" value={business.phone} />
              <Row label="Address" value={business.address} />
              <Row label="Location" value={`${lat}, ${lng}`} />
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Your account</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <Row label="Name" value={user.name} />
              <Row label="Phone" value={user.phone} />
              <Row label="Role" value={user.role} />
            </dl>
          </CardContent>
        </Card>
        <CustomerPageCard slug={business.slug} />
        <AssignmentSettings />
      </div>
    </>
  );
}
