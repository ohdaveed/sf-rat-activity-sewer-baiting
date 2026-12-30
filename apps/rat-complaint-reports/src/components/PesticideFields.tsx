import { Input } from '@project/components/ui/input';
import { NativeSelect } from '@project/components/ui/native-select';
import { PESTICIDE_UNITS } from '../lib/pest-details';
import { PESTICIDES, type PesticideAnswer } from '../lib/pesticide';
import { Field, fieldInputClass } from './field-controls';

const UNIT_LABELS: Partial<Record<(typeof PESTICIDE_UNITS)[number], string>> = { 'fl oz': 'fluid ounces', Briquets: 'briquets' };

/** How much of one product. The label details are asked only for a product that isn't on the list. */
export function PesticideFields({ item, id, onChange }: { item: PesticideAnswer; id: string; onChange: (next: Partial<PesticideAnswer>) => void }) {
  const listed = item.product === 'Other' ? null : PESTICIDES[item.product];
  const amount = (label: string) => <Field label={label} htmlFor={`${id}-amount`}><Input id={`${id}-amount`} inputMode="decimal" className={fieldInputClass} value={item.amount} maxLength={8} onChange={event => onChange({ amount: event.target.value })} /></Field>;
  if (listed) return amount(`${item.product}: how many ${UNIT_LABELS[listed.unit] ?? listed.unit}?`);
  return (
    <>
      <Field label="Other product name" htmlFor={`${id}-name`}><Input id={`${id}-name`} className={fieldInputClass} value={item.name ?? ''} maxLength={200} onChange={event => onChange({ name: event.target.value })} /></Field>
      <Field label="Registration number" htmlFor={`${id}-registration`} hint="On the label, after “EPA Reg. No.”"><Input id={`${id}-registration`} className={fieldInputClass} value={item.registration ?? ''} maxLength={60} onChange={event => onChange({ registration: event.target.value })} /></Field>
      <div className="grid grid-cols-[2fr_3fr] gap-3">
        {amount('Amount')}
        <Field label="Unit" htmlFor={`${id}-unit`}>
          <NativeSelect id={`${id}-unit`} value={item.unit ?? ''} onChange={event => onChange({ unit: PESTICIDE_UNITS.find(unit => unit === event.target.value) })}>
            <option value="" disabled>Choose…</option>
            {PESTICIDE_UNITS.map(unit => <option key={unit} value={unit}>{unit}</option>)}
          </NativeSelect>
        </Field>
      </div>
    </>
  );
}
