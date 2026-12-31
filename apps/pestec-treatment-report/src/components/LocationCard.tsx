import { useContext, useEffect, useRef, useState } from 'react';
import { Bug, Check, Crosshair, Droplets, Trash2 } from 'lucide-react';
import { Badge } from '@project/components/ui/badge';
import { FieldDescriptionContext, moveRadioChoice, radioTabIndex } from '@project/components/lib/form-a11y';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { Input, type InputProps } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { NativeSelect } from '@project/components/ui/native-select';
import { Spinner } from '@project/components/ui/spinner';
import {
  AMOUNTS_OPTIONAL, baitEatenChoices, isBurrow, baitUnitChoices, evidenceChoices, fitsNoneSeen, MISSING_HARDWARE, MOSQUITOES_SEEN, MOSQUITO_LEVELS,
  MOSQUITO_LEVEL_HELP, obstructionChoices, OTHER_PRODUCT, STANDING_WATER, STRUCTURE_LABELS, structureChoices, structureLabel, TREATED, whyNotChoices, reasonOf,
} from '../lib/pestec-form';
import { mosquitoShown, pickEvidence, type FormLocation } from '../lib/form-state';
import { withReason, withStructure, withTreated } from '../lib/not-baited';
import { ChoiceChips, Field, MultiChips, YesNo, pressedClass } from './controls';
import { PhotoPicker, type Photo, type PhotoStatus } from './PhotoPicker';

type Props = {
  index: number;
  value: FormLocation;
  onChange: (patch: Partial<FormLocation>) => void;
  onRemove?: () => void;
  /** True on an Initial baiting visit: no earlier bait is there, so the two questions about bait eaten are left out. */
  firstVisit: boolean;
  /** True once Send would accept this card as it is. */
  done: boolean;
  baitProducts: string[];
  errors: Record<string, string>;
  photosRemaining: number;
  onAddPhoto: (photo: Photo) => void;
  onPhotoStatus: (status: PhotoStatus | null) => void;
  /** True while the phone looks up its location. Send waits for it. */
  onLocating: (locating: boolean) => void;
};

function DescribedInput(props: InputProps) {
  const description = useContext(FieldDescriptionContext);
  return <Input {...description} {...props} />;
}

export function LocationCard({ index, value, onChange, onRemove, firstVisit, done, baitProducts, errors, photosRemaining, onAddPhoto, onPhotoStatus, onLocating }: Props) {
  const err = (field: string) => errors[`locations.${index}.${field}`];
  const id = (field: string) => `loc-${value.key}-${field}`;
  const [locating, setLocating] = useState(false);
  const baited = value.treated === 'Baited';
  const burrow = isBurrow(value.structureType);
  const amountsOptional = burrow || !firstVisit && value.baitEaten !== null && AMOUNTS_OPTIONAL.has(value.baitEaten);
  const mosquitoVisible = mosquitoShown(value);
  const mosquitoesFound = Boolean(value.mosquitoesSeen && value.mosquitoesSeen !== 'None');

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) return;
    setLocating(true);
    onLocating(true);
    let waiting = true;
    const finish = () => {
      if (!waiting) return false;
      waiting = false;
      clearTimeout(timer);
      stopLocating.current = () => {};
      onLocating(false);
      setLocating(false);
      return true;
    };
    // The browser's own timeout doesn't run while its permission question is open.
    const timer = setTimeout(finish, 20_000);
    stopLocating.current = finish;
    navigator.geolocation.getCurrentPosition(
      position => { if (finish()) onChange({ latitude: position.coords.latitude.toFixed(6), longitude: position.coords.longitude.toFixed(6) }); },
      finish,
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  const reason = reasonOf(value.notes ?? '');
  // A card that was removed or replaced must not pass on a late answer.
  const stopLocating = useRef<() => unknown>(() => {});
  useEffect(() => () => { stopLocating.current(); }, []);

  return (
    <Card asChild className="p-4 sm:p-6">
      <section aria-labelledby={id('title')}>
        <div className="mb-4 flex items-center justify-between gap-2">
        <h3 id={id('title')} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-base font-bold">
          <span>{index + 1}. {value.structureType === 'Other' ? 'Other structure' : value.structureType ? structureLabel(value.structureType) : 'Structure'}</span>
          {/* In the heading, so a screen reader hears "Done" with the card's name. */}
          {done && <Badge tone="quiet" className="font-sans font-semibold"><Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />Done</Badge>}
        </h3>
        {onRemove && <Button type="button" variant="ghost" size="sm" className="h-11 shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={onRemove}><Trash2 className="mr-1.5 h-4 w-4" />Remove</Button>}
      </div>

      <div className="space-y-5">
        <Field label="What did you treat or check?" error={err('structureType')}>
          <ChoiceChips name="Structure" columns={2} options={structureChoices(value.structureType)} labels={STRUCTURE_LABELS} value={value.structureType} onChange={structureType => onChange(withStructure(value, structureType))} />
        </Field>
        <Field label="Where is it?" htmlFor={id('location')} hint="Street address or intersection, for example 24th St & Folsom." error={err('location')}>
          <Input id={id('location')} className="h-11 text-base sm:text-sm" value={value.location} maxLength={300} onChange={event => onChange({ location: event.target.value })} />
        </Field>
        {!burrow && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Node ID (optional)" htmlFor={id('structureId')} hint="Numbers only, for example 100865." error={err('structureId')}>
            <Input id={id('structureId')} inputMode="numeric" className="h-11 text-base sm:text-sm" value={value.structureId ?? ''} maxLength={100} onChange={event => onChange({ structureId: event.target.value })} />
          </Field>
          <Field label="PUC ID (optional)" htmlFor={id('pucId')} hint="Starts with N-, for example N-11106.">
            <Input id={id('pucId')} className="h-11 text-base sm:text-sm" value={value.pucId ?? ''} maxLength={100} onChange={event => onChange({ pucId: event.target.value })} />
          </Field>
        </div>}
        <Field label="GPS (optional)" hint="Prefilled from DPH's pin. Tap the button while standing there to use your phone's location." error={err('latitude') ?? err('longitude')}>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><span className="text-xs font-semibold text-foreground">Latitude</span><DescribedInput id={id('latitude')} aria-label="Latitude" inputMode="decimal" className="h-12 text-base sm:text-sm" placeholder="37.732144" value={value.latitude} onChange={event => onChange({ latitude: event.target.value })} /></div>
            <div className="space-y-1"><span className="text-xs font-semibold text-foreground">Longitude</span><DescribedInput id={id('longitude')} aria-label="Longitude" inputMode="decimal" className="h-12 text-base sm:text-sm" placeholder="-122.447295" value={value.longitude} onChange={event => onChange({ longitude: event.target.value })} /></div>
          </div>
          <Button type="button" variant="outline" className="mt-2 h-11" onClick={useMyLocation} disabled={locating}>
            {locating ? <Spinner /> : <Crosshair className="mr-2 h-4 w-4" />}Use my location
          </Button>
        </Field>

        <div className="border-t pt-5">
          <Field label="Did you bait it?" error={err('treated')}>
            <ChoiceChips name="Treated" options={TREATED} value={value.treated} onChange={treated => onChange(withTreated(value, treated))} />
          </Field>
          {value.treated === 'Not baited' && (
            <div className="mt-4 space-y-4 rounded-xl bg-muted/40 p-3 sm:p-4">
              <Field label="Why not?" error={reason ? undefined : err('notes')}>
                <ChoiceChips name="Why not" options={whyNotChoices(value.structureType)} value={reason ?? null} onChange={picked => onChange(withReason(value, picked))} />
              </Field>
              <Field label="Details" htmlFor={id('notes')} hint="This is a public record. Do not include residents' names or contact details." error={reason ? err('notes') : undefined} count={{ current: (value.notes ?? '').length, max: 1700 }}>
                <Textarea id={id('notes')} rows={2} className="text-base sm:text-sm" value={value.notes ?? ''} maxLength={1700} onChange={event => onChange({ notes: event.target.value })} />
              </Field>
            </div>
          )}
        </div>

        {baited && (
          <div className="space-y-5 rounded-xl bg-muted/40 p-3 sm:p-4">
            <Field label="Bait product" htmlFor={id('baitProduct')} error={err('baitProduct')}>
              <NativeSelect id={id('baitProduct')} value={value.baitProduct ?? ''} onChange={event => onChange({ baitProduct: event.target.value })}>
                <option value="">Choose…</option>
                {/* A product DPH took off the list since this was filled in. */}
                {value.baitProduct && !baitProducts.includes(value.baitProduct) && <option value={value.baitProduct}>{value.baitProduct}</option>}
                {baitProducts.map(product => <option key={product} value={product}>{product === OTHER_PRODUCT ? 'Other (type it below)' : product}</option>)}
              </NativeSelect>
            </Field>
            {value.baitProduct === OTHER_PRODUCT && (
              <Field label="Product name" htmlFor={id('baitProductOther')} error={err('baitProductOther')}>
                <Input id={id('baitProductOther')} className="h-11 text-base sm:text-sm" value={value.baitProductOther ?? ''} maxLength={120} onChange={event => onChange({ baitProductOther: event.target.value })} />
              </Field>
            )}
            {!firstVisit && <Field label={burrow ? 'How much bait was eaten? (optional)' : 'How much bait was eaten?'} hint="Of the bait left on the last visit." error={err('baitEaten')}>
              <ChoiceChips name="Bait eaten" options={baitEatenChoices(value.structureType)} value={value.baitEaten} onChange={baitEaten => onChange({ baitEaten })} />
            </Field>}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label={`Bait placed${amountsOptional ? ' (optional)' : ''}`} className={firstVisit ? 'col-span-2 sm:col-span-1' : undefined} htmlFor={id('baitPlaced')} error={err('baitPlaced')}>
                <Input id={id('baitPlaced')} inputMode="decimal" className="h-11 text-base sm:text-sm" value={value.baitPlaced} onChange={event => onChange({ baitPlaced: event.target.value })} />
              </Field>
              {!firstVisit && <Field label={`Bait consumed${amountsOptional ? ' (optional)' : ''}`} htmlFor={id('baitConsumed')} error={err('baitConsumed')}>
                <Input id={id('baitConsumed')} inputMode="decimal" className="h-11 text-base sm:text-sm" value={value.baitConsumed} onChange={event => onChange({ baitConsumed: event.target.value })} />
              </Field>}
              <Field label="Unit" className="col-span-2 sm:col-span-1" error={err('baitUnit')}>
                <ChoiceChips name="Unit" columns={3} options={baitUnitChoices(value.baitUnit)} value={value.baitUnit} onChange={baitUnit => onChange({ baitUnit })} />
              </Field>
            </div>
          </div>
        )}

        <Field label="Evidence of activity (optional)" error={err('evidence')}>
          <MultiChips name="Evidence of activity" options={evidenceChoices(value.structureType)} value={value.evidence ?? []} exclusive="None seen" fits={fitsNoneSeen} onChange={evidence => onChange(pickEvidence(value, evidence))} />
        </Field>

        <div className="grid gap-5 border-t pt-5">
          <Field label="Was it obstructed?" error={err('obstructed')}>
            <YesNo name="Obstructed" value={value.obstructed} onChange={obstructed => onChange({ obstructed })} />
          </Field>
          {value.obstructed && (
            <>
              <Field label="What blocked it?" error={err('obstructionTypes')}>
                <MultiChips name="Obstruction types" options={obstructionChoices(value.structureType)} value={value.obstructionTypes ?? []} onChange={obstructionTypes => onChange({ obstructionTypes })} />
              </Field>
              <Field label={`Obstruction notes${value.obstructionTypes?.includes('Other') ? '' : ' (optional)'}`} htmlFor={id('obstructionNotes')} error={err('obstructionNotes')}>
                <Input id={id('obstructionNotes')} className="h-11 text-base sm:text-sm" value={value.obstructionNotes ?? ''} maxLength={500} onChange={event => onChange({ obstructionNotes: event.target.value })} />
              </Field>
            </>
          )}
          {!burrow && <Field label="Missing hardware (optional)" error={err('missingHardware')}>
            <MultiChips name="Missing hardware" options={MISSING_HARDWARE} value={value.missingHardware ?? []} exclusive="None" onChange={missingHardware => onChange({ missingHardware })} />
          </Field>}
          {(value.missingHardware ?? []).some(item => item !== 'None') && (
            <Field label="Replaced on this visit?">
              <YesNo name="Hardware replaced" value={value.hardwareReplaced} onChange={hardwareReplaced => onChange({ hardwareReplaced })} />
            </Field>
          )}
        </div>

        {!burrow && <div className="grid gap-5 rounded-xl border border-dashed p-3 sm:p-4">
          <p className="flex items-center gap-2 text-sm font-bold"><Droplets className="h-4 w-4 text-primary" />Mosquito check</p>
          <Field label="Standing water?" error={err('standingWater')}>
            <ChoiceChips name="Standing water" columns={3} options={STANDING_WATER} value={value.standingWater} onChange={standingWater => onChange({ standingWater })} />
          </Field>
          {!mosquitoVisible && (
            <Button type="button" variant="link" className="h-auto justify-start p-0 text-sm" onClick={() => onChange({ showMosquito: true, mosquitoesSeen: 'Adults' })}><Bug className="mr-1.5 h-4 w-4" />I saw adult mosquitoes</Button>
          )}
          {mosquitoVisible && (
            <Field label="Mosquitoes seen?" error={err('mosquitoesSeen')}>
              <ChoiceChips name="Mosquitoes seen" options={MOSQUITOES_SEEN} value={value.mosquitoesSeen} onChange={mosquitoesSeen => onChange({ mosquitoesSeen })} />
            </Field>
          )}
          {mosquitoVisible && mosquitoesFound && (
            <Field label="How many?" error={err('mosquitoLevel')}>
              <FieldDescriptionContext.Consumer>
                {description => (
                  <div role="radiogroup" aria-label="How many mosquitoes" {...description} onKeyDown={moveRadioChoice} className="grid gap-2">
                    {MOSQUITO_LEVELS.map((level, index) => (
                      <button key={level} type="button" role="radio" tabIndex={radioTabIndex(MOSQUITO_LEVELS, value.mosquitoLevel, index)} aria-checked={value.mosquitoLevel === level} onClick={() => onChange({ mosquitoLevel: level })}
                        className={`min-h-11 rounded-lg border px-3 py-2 text-left text-sm transition ${pressedClass} ${value.mosquitoLevel === level ? 'border-primary bg-primary text-primary-foreground active:bg-primary/85' : 'border-input bg-background hover:bg-muted active:bg-muted'}`}>
                        <span className="font-semibold">{level}</span><span className="block text-xs opacity-80">{MOSQUITO_LEVEL_HELP[level]}</span>
                      </button>
                    ))}
                  </div>
                )}
              </FieldDescriptionContext.Consumer>
            </Field>
          )}
        </div>}

        {value.treated !== 'Not baited' && <Field label="Notes (optional)" htmlFor={id('notes')} hint="This is a public record. Do not include residents' names or contact details." error={err('notes')} count={{ current: (value.notes ?? '').length, max: 1700 }}>
          <Textarea id={id('notes')} rows={2} className="text-base sm:text-sm" value={value.notes ?? ''} maxLength={1700} onChange={event => onChange({ notes: event.target.value })} />
        </Field>}
        <Field label="Photos (optional)" hint="Photos are public records. Keep people, faces and license plates out of frame." error={err('photos')}>
          <PhotoPicker photos={value.photos ?? []} remaining={photosRemaining} onAdd={onAddPhoto} onRemove={at => onChange({ photos: value.photos.filter((_, i) => i !== at) })} onStatus={onPhotoStatus} />
        </Field>
      </div>
      </section>
    </Card>
  );
}
