import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Eye, EyeOff, Map as MapIcon, Package, Plus } from 'lucide-react';
import { Skeleton } from '@project/components/ui/skeleton';
import { Loading } from '@project/components/ui/loading';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { addBaitProduct, listBaitProducts, setBaitProductActive } from '../lib/pestec-staff.functions';
import type { BaitProduct } from '../lib/reports.types';
import { LoadProblem } from './LoadProblem';
import { MapLinkSettings } from './MapLinkSettings';
import { SettingsSection } from './SettingsSection';

const productsKey = ['pestecOptions', 'bait'] as const;

/** The bait products on Pestec's form, and the link to Pestec's map. */
export function PestecSettings({ canEdit }: { canEdit: boolean }) {
  return (
    <>
      <BaitProducts canEdit={canEdit} />
      {canEdit && (
        <SettingsSection id="map-link" icon={<MapIcon className="h-5 w-5" />} title="Pestec map link" description="Opens a map of catch basins with mosquito larvae and of baiting requests sent to Pestec. No sign-in is needed, so anyone with the link can see it. It never shows complaints, residents or staff names.">
          <MapLinkSettings />
        </SettingsSection>
      )}
    </>
  );
}

function BaitProducts({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [label, setLabel] = useState('');
  const products = useQuery({ queryKey: productsKey, queryFn: () => listBaitProducts(), staleTime: 30_000 });
  const add = useMutation({
    mutationFn: () => addBaitProduct({ data: { label } }),
    onSuccess: async () => { setLabel(''); await queryClient.invalidateQueries({ queryKey: productsKey }); toast.success('Bait product added.'); },
    onError: err => toast.error(err.message),
  });
  const toggle = useMutation({
    mutationFn: (item: BaitProduct) => setBaitProductActive({ data: { id: item.id, active: !item.active } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productsKey }),
    onError: err => toast.error(err.message),
  });
  return (
    <SettingsSection id="bait-products" icon={<Package className="h-5 w-5" />} title="Bait products" description="The products Pestec picks from on the treatment form. “Other” always stays, so Pestec can type a product that isn’t listed.">
      {canEdit && <form onSubmit={event => { event.preventDefault(); if (label.trim()) add.mutate(); }} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1 space-y-2"><Label htmlFor="baitProduct" className="font-label text-label-md">Product name</Label><Input className="min-h-tap rounded bg-surface font-body text-body-md sm:text-body-sm" id="baitProduct" value={label} maxLength={120} onChange={event => setLabel(event.target.value)} placeholder="Product name as Pestec knows it" /></div>
        <Button type="submit" className="min-h-tap font-label text-label-md" disabled={add.isPending || !label.trim()}><Plus className="mr-2 h-4 w-4" />Add product</Button>
      </form>}
      {products.isPending ? <Loading label="Loading bait products" className="mt-lg"><Skeleton className="h-12" /></Loading> : products.isLoadingError ? <LoadProblem query={products} /> : (
        <ul className="mt-5 divide-y border-t border-border">
          {(products.data ?? []).map((item: BaitProduct) => (
            <li key={item.id} className="flex items-center gap-3 py-3">
              <span className={`min-w-0 flex-1 truncate font-body text-body-sm ${item.active ? '' : 'text-muted-foreground line-through'}`}>{item.label}</span>
              {canEdit && item.label !== 'Other' && <Button variant="ghost" size="sm" className="min-h-tap font-label text-label-md" disabled={toggle.isPending} onClick={() => toggle.mutate(item)}>{item.active ? <><EyeOff className="mr-1.5 h-4 w-4" />Hide</> : <><Eye className="mr-1.5 h-4 w-4" />Show</>}</Button>}
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}
