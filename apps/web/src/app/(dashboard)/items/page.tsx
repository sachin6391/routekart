'use client';

import type { Product } from '@routekart/shared';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app-shell';
import { ItemDialog } from '@/components/items/item-dialog';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/states';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useDeleteProduct, useProducts, useSaveProduct } from '@/hooks/use-products';
import { formatPaise } from '@/lib/format';

function StockButton({ item }: { item: Product }) {
  const save = useSaveProduct();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={save.isPending}
      aria-label={`${item.name}: ${item.available ? 'in stock' : 'out of stock'}. Change`}
      className={item.available ? 'text-green-700' : 'text-muted-foreground'}
      onClick={() => save.mutate({ id: item.id, input: { available: !item.available } })}
    >
      {item.available ? 'In stock' : 'Out of stock'}
    </Button>
  );
}

function DeleteButton({ item }: { item: Product }) {
  const remove = useDeleteProduct();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Delete ${item.name}`}>
          <Trash2 />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {item.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Customers can no longer order it. Orders already placed do not change. To hide it for a
            while, mark it out of stock instead.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep item</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={() =>
              remove.mutate(item.id, { onSuccess: () => toast.success(`${item.name} deleted`) })
            }
          >
            Yes, delete it
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export default function ItemsPage() {
  const products = useProducts();
  /** An item being edited, 'new' for a new one, or null. */
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const addButton = (
    <Button onClick={() => setEditing('new')}>
      <Plus /> Add item
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Items"
        description="What customers can order on your page."
        actions={addButton}
      />

      {products.isPending ? (
        <TableSkeleton columns={4} />
      ) : products.isError ? (
        <ErrorState error={products.error} onRetry={() => void products.refetch()} />
      ) : products.data.length === 0 ? (
        <EmptyState
          title="No items yet. Add your first item"
          description="Customers can order from your page once it has items."
          action={addButton}
        />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead className="w-24">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.data.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="whitespace-normal">
                    <p className="font-medium">{item.name}</p>
                    {item.description ? (
                      <p className="text-xs text-muted-foreground">{item.description}</p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatPaise(item.price)}
                  </TableCell>
                  <TableCell>
                    <StockButton item={item} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditing(item)}
                      aria-label={`Edit ${item.name}`}
                    >
                      <Pencil />
                    </Button>
                    <DeleteButton item={item} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <ItemDialog
        open={editing !== null}
        item={editing === 'new' ? null : editing}
        onClose={() => setEditing(null)}
      />
    </>
  );
}
