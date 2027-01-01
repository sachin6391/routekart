'use client';

import { Copy, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { WEB_URL } from '@/lib/env';

/** The link the shop gives its customers. Rendered only after login, so `window` exists. */
export function CustomerPageCard({ slug }: { slug: string }) {
  const path = `/shop/${slug}`;
  const link = `${WEB_URL || window.location.origin}${path}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Customer page link copied');
    } catch {
      // Clipboard needs https or localhost; the link is on the card to copy by hand.
      toast.message('Could not copy. Select the link and copy it.');
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Customer page</CardTitle>
        <CardDescription>
          Share this link. Customers log in with an OTP, order your items and see their orders.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="rounded-md bg-muted px-3 py-2 text-sm break-all select-all">{link}</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void copy()}>
            <Copy /> Copy link
          </Button>
          <Button asChild variant="ghost" size="sm">
            <a href={path} target="_blank" rel="noreferrer">
              <ExternalLink /> Open
            </a>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
