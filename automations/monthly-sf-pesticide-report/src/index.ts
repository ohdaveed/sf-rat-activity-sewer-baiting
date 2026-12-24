import { zite } from 'zitejs/db';
import { Email } from 'zitejs/email';
import { createAutomation } from 'zitejs/start';

const timezone = 'America/Los_Angeles';
const recipient = 'nader.shatara@sfdph.org';
const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function previousMonth() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = Number(parts.find(part => part.type === 'year')?.value);
  const month = Number(parts.find(part => part.type === 'month')?.value);
  const start = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
  const end = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
  const label = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${start}T12:00:00Z`));
  return { start, end, label };
}

type Application = {
  id: string;
  product: string | null;
  registrationNumber: string | null;
  amount: number | string | null;
  unit: string | null;
  appliedAt: string | null;
  location: string | null;
  crossStreet: string | null;
  zipCode: string | null;
};

async function getApplications(start: string, end: string) {
  const applications: Application[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { rows } = await zite.sql({
      query: `
        SELECT id::text AS id, product, "registrationNumber", amount, unit,
          "appliedAt" AS "appliedAt", location, "crossStreet", "zipCode"
        FROM "PesticideApplications"
        WHERE "appliedAt" IS NOT NULL
          AND ("appliedAt" AT TIME ZONE 'America/Los_Angeles')::date >= $1::date
          AND ("appliedAt" AT TIME ZONE 'America/Los_Angeles')::date < $2::date
          AND NOT COALESCE("enteredByMistake", false)
          AND COALESCE(location, '') NOT ILIKE 'TEST%'
          AND (
            left(COALESCE("zipCode", ''), 3) = '941'
            OR ("zipCode" IS NULL AND latitude BETWEEN 37.70 AND 37.83
              AND longitude BETWEEN -122.52 AND -122.35)
          )
        UNION ALL
        SELECT a.id::text AS id, a."pesticideProduct" AS product, NULL AS "registrationNumber",
          a."pesticideAmount" AS amount, a."pesticideUnit" AS unit,
          a."loggedAt" AS "appliedAt", a.location, a."crossStreet", a."zipCode"
        FROM "ActivityAreas" a
        WHERE a."pesticideProduct" IS NOT NULL
          AND a."loggedAt" IS NOT NULL
          AND (a."loggedAt" AT TIME ZONE 'America/Los_Angeles')::date >= $1::date
          AND (a."loggedAt" AT TIME ZONE 'America/Los_Angeles')::date < $2::date
          AND COALESCE(a.location, '') NOT ILIKE 'TEST%'
          AND (
            left(COALESCE(a."zipCode", ''), 3) = '941'
            OR (a."zipCode" IS NULL AND a.latitude BETWEEN 37.70 AND 37.83
              AND a.longitude BETWEEN -122.52 AND -122.35)
          )
          AND NOT EXISTS (
            SELECT 1 FROM "ActivityAreasPesticideApplications" link
            WHERE link."activityAreasId" = a.id
          )
        ORDER BY "appliedAt" ASC, id ASC
        LIMIT 1000 OFFSET $3
      `,
      params: [start, end, offset],
    });
    applications.push(...rows as Application[]);
    if (rows.length < 1000) break;
  }
  return applications;
}

function applicationRow(application: Application) {
  const parsedDate = application.appliedAt ? new Date(application.appliedAt) : null;
  const appliedAt = parsedDate && !Number.isNaN(parsedDate.getTime())
    ? new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(parsedDate)
    : '—';
  const amount = application.amount == null ? '—' : `${Number(application.amount)} ${application.unit ?? ''}`.trim();
  const address = [application.location, application.crossStreet].filter(Boolean).join(' & ') || '—';
  return `<tr>
    <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;white-space:nowrap;">${escapeHtml(appliedAt)}</td>
    <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;">${escapeHtml(application.product || '—')}</td>
    <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;">${escapeHtml(application.registrationNumber || '—')}</td>
    <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;white-space:nowrap;">${escapeHtml(amount)}</td>
    <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;">${escapeHtml(address)}</td>
    <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;">${escapeHtml(application.zipCode || '—')}</td>
  </tr>`;
}

export default createAutomation({
  description: 'Emails the previous month’s San Francisco pesticide applications on the 8th',
  on: {
    type: 'schedule',
    frequency: 'monthly',
    monthlyDay: { type: 'dayOfMonth', day: 8 },
    times: ['09:00'],
    timezone,
  },
  run: async ({ step }) => {
    const period = previousMonth();
    const applications = await getApplications(period.start, period.end);
    const rows = applications.map(applicationRow).join('');
    const table = applications.length
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;font-size:13px;">
          <thead><tr>
            <th align="left" style="padding:8px 6px;border-bottom:2px solid #9ca3af;">Applied</th>
            <th align="left" style="padding:8px 6px;border-bottom:2px solid #9ca3af;">Product</th>
            <th align="left" style="padding:8px 6px;border-bottom:2px solid #9ca3af;">EPA reg. no.</th>
            <th align="left" style="padding:8px 6px;border-bottom:2px solid #9ca3af;">Amount</th>
            <th align="left" style="padding:8px 6px;border-bottom:2px solid #9ca3af;">Location</th>
            <th align="left" style="padding:8px 6px;border-bottom:2px solid #9ca3af;">ZIP</th>
          </tr></thead><tbody>${rows}</tbody>
        </table>`
      : '<p style="margin:0;">No pesticide applications were recorded for this period.</p>';
    const result = await step.run(`send-report-${period.start}`, () => Email.send({
      to: recipient,
      subject: `San Francisco pesticide report — ${period.label}`,
      lang: 'en',
      idempotencyKey: `sf-pesticide-report-${period.start}`,
      html: `
        <div style="display:none;max-height:0;overflow:hidden;">${applications.length} pesticide application${applications.length === 1 ? '' : 's'} recorded in San Francisco for ${escapeHtml(period.label)}.</div>
        <h1 style="margin:0 0 8px;font-size:22px;">San Francisco pesticide applications</h1>
        <p style="margin:0 0 20px;">${escapeHtml(period.label)} · ${applications.length} application${applications.length === 1 ? '' : 's'}</p>
        ${table}
        <p style="margin:20px 0 0;font-size:13px;">Includes records with San Francisco ZIP codes or, when ZIP is missing, coordinates within the city area. Entries marked as mistakes and test records are omitted.</p>
      `,
    }));
    if (!result.success) throw new Error('The monthly pesticide report email could not be sent.');
    if (result.warnings?.length) console.warn('Monthly pesticide report email warnings:', result.warnings);
    return { month: period.label, applications: applications.length, sent: true };
  },
});
