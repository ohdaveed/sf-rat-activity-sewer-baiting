import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banner } from '@project/components/ui/banner';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { TextField } from '@project/components/ui/text-field';
import { getMyAccess } from '../lib/reports.functions';
import { getMyWorkPhone, saveMyWorkPhone } from '../lib/baiting.functions';
import { FlaskConical, Lock, Phone } from 'lucide-react';
import { getEmailTestMode } from '../lib/pestec-staff.functions';
import { toast } from 'sonner';
import { settingsSections } from '../lib/settings-sections';
import { EmailLists } from './EmailLists';
import { PestecSettings } from './PestecSettings';
import { SettingsSection } from './SettingsSection';
import { SupervisorSettings } from './SupervisorSettings';

export function SettingsPanel() {
  const [workPhone, setWorkPhone] = useState('');
  const queryClient = useQueryClient();
  const emailMode = useQuery({ queryKey: ['pestec', 'email-mode'], queryFn: () => getEmailTestMode(), staleTime: 30_000 });
  const profilePhone = useQuery({ queryKey: ['profile', 'work-phone'], queryFn: () => getMyWorkPhone(), staleTime: 30_000 });
  useEffect(() => {
    if (profilePhone.data) setWorkPhone(profilePhone.data.workPhone);
  }, [profilePhone.data]);
  const savePhone = useMutation({
    mutationFn: () => saveMyWorkPhone({ data: { workPhone } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['profile', 'work-phone'] });
      toast.success('Work phone saved.');
    },
    onError: err => toast.error(err instanceof Error ? err.message : 'Could not save your work phone.'),
  });
  // Only supervisors change these lists (spec 2); the server refuses anyone else.
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  const canEdit = Boolean(access.data?.isSupervisor);
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div><h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">Settings</h1><p className="mt-2 max-w-2xl font-body text-body-sm text-muted-foreground">Your work phone, who gets Pestec emails, where Pestec’s replies and reports go, and the bait products on Pestec’s form.</p></div>
      {emailMode.data?.testMode && <Banner icon={FlaskConical} title="Email test mode is on"><p>Every email goes to the Pestec replies address below until test mode is turned off. Nothing reaches Pestec, and requests stay “Not sent”.</p></Banner>}
      {/* From 840px the section links stay at the left while the sections scroll. */}
      <div className="space-y-6 min-[840px]:grid min-[840px]:grid-cols-[11rem_minmax(0,1fr)] min-[840px]:items-start min-[840px]:gap-xl min-[840px]:space-y-0">
      <nav aria-label="Settings sections" className="min-[840px]:sticky min-[840px]:top-24">
        <ul className="flex flex-wrap gap-x-5 border-y border-border font-label text-label-md min-[840px]:flex-col min-[840px]:border-y-0">
          {settingsSections(canEdit).map(section => <li key={section.id}><a href={`#${section.id}`} className="inline-flex min-h-tap items-center rounded text-link underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{section.label}</a></li>)}
        </ul>
      </nav>
      <div className="min-w-0 space-y-6">
      <SettingsSection id="my-profile" icon={<Phone />} title="My profile" description="Every technician can set their work phone here. It is included on baiting requests you file.">
        <form
          onSubmit={event => {
            event.preventDefault();
            savePhone.mutate();
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <TextField label="Work phone" htmlFor="myWorkPhone" className="min-w-0 flex-1 sm:max-w-xs">
            <Input
              id="myWorkPhone"
              type="tel"
              autoComplete="tel"
              className="min-h-tap rounded bg-surface font-body text-body-md placeholder:text-muted-foreground/80 sm:text-body-sm"
              value={workPhone}
              onChange={event => setWorkPhone(event.target.value)}
              placeholder="e.g. (415) 555-0100"
            />
          </TextField>
          <Button type="submit" className="min-h-tap cursor-pointer font-label text-label-md" disabled={savePhone.isPending}>
            {savePhone.isPending ? 'Saving...' : 'Save work phone'}
          </Button>
        </form>
      </SettingsSection>
      {access.isSuccess && !canEdit && <Banner tone="info" icon={Lock}>You can see these settings. Only supervisors can change them.</Banner>}
      <EmailLists canEdit={canEdit} />
      <PestecSettings canEdit={canEdit} />
      <SupervisorSettings canEdit={canEdit} />
      </div>
      </div>
    </div>
  );
}
