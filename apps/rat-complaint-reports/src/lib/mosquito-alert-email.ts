import { APP_URL } from './app-id';
import { formatFullDay } from './dates';
import { escapeEmail } from './email-layout';
import { spotInWords } from './email-map';
import type { PestDetails } from './pest-details';
import { isTreatmentFailure } from './pesticide';

export type MosquitoAlert = {
  requestId: string;
  requestNumber: string;
  /** What the technician recorded. Left out when only the catch basin switch was used. */
  found?: Omit<PestDetails, 'otherPest' | 'cockroachLocation'>;
  /** Set when larvae or pupae keep coming back to this catch basin. */
  repeats?: string[];
  /** The corner or side of the street, such as "NW corner". */
  exactSpot?: string;
  location: string;
  crossStreet: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  dateObserved: string;
  observedAt?: string;
  appliedAt?: string;
  notes?: string;
  requesterName: string;
  photos: Array<{ url: string; filename: string }>;
};

function formatMosquitoDateTime(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles', timeZoneName: 'short',
  }).format(date);
}

/** The email staff get when a technician logs mosquitoes. `onAlertsList` is false when it goes to the fallback address. */
export function mosquitoAlertEmail(args: MosquitoAlert, onAlertsList: boolean): { subject: string; html: string } {
  const stages = args.found?.mosquitoLifeStage ?? [];
  const source = args.found?.standingWaterSource ?? '';
  // Phones with the older form send no life stage, only that a catch basin had larvae.
  const inBasin = !stages.length || source.includes('Catch basin');
  const waits = !stages.length || isTreatmentFailure(source, stages);
  const level = args.found?.mosquitoLevel ?? '';
  const pesticide = args.found?.pesticide ?? '';
  // Not "treated": that is Pestec's work, and a catch basin still needs a supervisor after we apply pesticide.
  const repeats = args.repeats?.map(spotInWords).join('. ') ?? '';
  const found = new Intl.ListFormat('en-US').format(stages.length ? stages.map(stage => stage.toLowerCase()) : ['larvae']);
  const headline = `${found.charAt(0).toUpperCase()}${found.slice(1)} found${inBasin ? ' in a catch basin' : ''}`;
  const reportType = args.found?.mosquitoReportType ?? '';
  const observedAt = args.observedAt ? formatMosquitoDateTime(args.observedAt) : formatFullDay(args.dateObserved);
  const pesticideAt = formatMosquitoDateTime(args.appliedAt || args.observedAt) || formatFullDay(args.dateObserved);
  const submittedAt = formatMosquitoDateTime(new Date().toISOString());
  const location = [args.exactSpot, args.location, args.crossStreet, args.zipCode].filter(Boolean).join(' · ');
  const subjectLocation = args.location.replace(/[\r\n]+/g, ' ').trim().slice(0, 48);
  const coordinates = args.latitude !== null && args.longitude !== null ? `${args.latitude}, ${args.longitude}` : '';
  const mapUrl = coordinates ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${args.latitude},${args.longitude}`)}` : '';
  const reportUrl = `${APP_URL}/mosquito-reports${reportType ? `?report=${encodeURIComponent(args.requestId)}` : ''}`;
  const backdated = reportType === 'Backdated report';
  const status = pesticide
    ? `✓ Pesticide applied${pesticideAt ? ` on ${escapeEmail(pesticideAt)}` : ''}${pesticide ? ` — ${escapeEmail(pesticide)}` : ''}`
    : waits ? '⚠ Action needed: No pesticide applied' : 'No pesticide applied';
  // Amber only when someone has to act.
  const [statusFill, statusInk] = pesticide ? ['#e7f4e4', '#1a4424'] : waits ? ['#fff1d2', '#5c4100'] : ['#f4f4f4', '#1f2933'];
  const stageTags = (stages.length ? stages : ['Larvae']).map(stage => `<span style="display:inline-block;margin:2px 4px 2px 0;padding:3px 8px;border:1px solid #b9c7d2;border-radius:12px;font-size:14px;line-height:20px;color:#1c3e57;">${escapeEmail(stage)}</span>`).join('');
  const summaryCell = (label: string, value: string, extra = '') => `<td class="mosquito-col" width="50%" valign="top" style="width:50%;padding:12px;border:1px solid #d6dde3;vertical-align:top;"><p style="margin:0 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;letter-spacing:.4px;font-weight:700;color:#4b5563;text-transform:uppercase;">${label}</p><p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;font-weight:700;color:#1f2933;">${value || 'Not recorded'}</p>${extra}</td>`;
  const html = `<style type="text/css">@media only screen and (max-width:600px){.mosquito-col{display:block!important;width:100%!important;box-sizing:border-box!important;}}</style>`
    + `<div style="display:none;max-height:0;overflow:hidden;">${escapeEmail(`${headline}${observedAt ? ` · Observed ${observedAt}` : ''}${waits ? ' · Waiting for supervisor review' : ''}`)}</div>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#1c3e57" style="padding:16px 20px;background-color:#1c3e57;color:#ffffff;font-family:Arial,Helvetica,sans-serif;"><p style="margin:0;font-size:14px;line-height:20px;font-weight:700;color:#ffffff;">San Francisco Department of Public Health</p><p style="margin:2px 0 0;font-size:13px;line-height:18px;color:#ffffff;">Healthy Housing &amp; Vector Control</p></td></tr><tr><td style="padding:20px 0 8px;"><h1 style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:24px;line-height:32px;color:#1c3e57;">${inBasin ? 'Catch Basin Mosquito Activity Report' : 'Mosquito Activity Report'}</h1></td></tr><tr><td bgcolor="${statusFill}" style="padding:12px 14px;background-color:${statusFill};color:${statusInk};font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;font-weight:700;">${status}${backdated ? ' <span style="display:inline-block;margin-left:8px;padding:2px 8px;border:1px solid #6b7280;border-radius:12px;background-color:#ffffff;color:#374151;font-size:12px;line-height:18px;font-weight:600;">Backdated Entry</span>' : ''}</td></tr></table>`
    + `<p style="margin:14px 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;color:#1f2933;">${waits ? 'This report is waiting in Review for a supervisor.' : 'This report is for your information.'}</p>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>${summaryCell('Location / Cross Streets', escapeEmail(location), mapUrl ? `<p style="margin:5px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;"><a href="${escapeEmail(mapUrl)}" style="color:#005ea2;text-decoration:underline;">Open in Google Maps</a></p>` : '')}${summaryCell('Date Observed', escapeEmail(observedAt))}</tr><tr>${summaryCell('GPS Coordinates', coordinates ? `Latitude: ${escapeEmail(args.latitude)}<br>Longitude: ${escapeEmail(args.longitude)}` : '')}${summaryCell('Standing Water', escapeEmail(source ? `${args.found?.mosquitoStandingWater || 'Yes'} · ${source}` : args.found?.mosquitoStandingWater || ''))}</tr><tr>${summaryCell('Life Stages Observed', stageTags)}${summaryCell('Inspector', escapeEmail(args.requesterName))}</tr><tr>${summaryCell('Activity Level', escapeEmail(level))}${summaryCell('Photos', args.photos.length ? `${args.photos.length} attached` : 'None attached')}</tr></table>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px;"><tr><td bgcolor="#f4f4f4" style="padding:14px 16px;border-left:4px solid #005ea2;background-color:#f4f4f4;color:#1f2933;font-family:Arial,Helvetica,sans-serif;"><p style="margin:0 0 6px;font-size:14px;line-height:20px;font-weight:700;color:#1c3e57;">Notes / Field Details</p><p style="margin:0;font-size:15px;line-height:23px;">${args.notes?.trim() ? escapeEmail(args.notes.trim()).replace(/\n/g, '<br>') : 'No extra field notes were entered.'}</p>${repeats ? `<p style="margin:10px 0 0;font-size:14px;line-height:21px;"><strong>Repeat activity:</strong> ${escapeEmail(repeats)}</p>` : ''}</td></tr></table>`
    + `<div style="text-align:center;padding:20px 0 12px;"><a class="button" href="${escapeEmail(reportUrl)}" style="background-color:#005ea2;color:#ffffff;border-radius:4px;">View Full Report</a></div>`
    + `<p style="margin:8px 0 0;padding:12px 0 0;border-top:1px solid #d6dde3;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:#4b5563;">Report ID: ${escapeEmail(args.requestId)} &nbsp;|&nbsp; Submitted: ${escapeEmail(submittedAt)}<br>For internal HHVC use only. Share only with authorized staff.</p>`
    + (onAlertsList ? '<p style="margin:12px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:19px;color:#4b5563;">You get this email because your address is on the Mosquito alerts list in Settings.</p>' : '');
  return {
    subject: `${inBasin ? 'Catch basin mosquito report' : 'Mosquito activity report'}${level ? ` (${level})` : ''}: ${subjectLocation}${pesticide ? ' — pesticide applied' : ''}`,
    html,
  };
}
