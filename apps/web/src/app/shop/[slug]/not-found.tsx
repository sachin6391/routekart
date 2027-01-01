import { EmptyState } from '@/components/states';

export default function ShopNotFound() {
  return (
    <main className="mx-auto max-w-lg p-4 pt-16">
      <EmptyState title="Shop not found" description="Check the link, or ask the shop for it." />
    </main>
  );
}
