import { sfDateTime } from './activity-row';
import { COLORS, emailPage, escapeEmail, FONT, small, strong } from './email-layout';
import { amountText } from './pest-details';

// The monthly pesticide report. `automations/monthly-sf-pesticide-report` loads the records and sends it.

export type ReportedApplication = {
  product: string | null;
  registrationNumber: string | null;
  amount: number | string | null;
  unit: string | null;
  appliedAt: string | null;
  location: string | null;
  crossStreet: string | null;
  zipCode: string | null;
};

/** The calendar month before `today` (YYYY-MM-DD): its first day, the first day after it, and its name. */
export function monthBefore(today: string): { start: string; end: string; label: string } {
  const [year, month] = today.split('-').map(Number) as [number, number];
  const start = new Date(Date.UTC(year, month - 2, 1));
  return {
    start: start.toISOString().slice(0, 10),
    end: `${today.slice(0, 7)}-01`,
    label: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(start),
  };
}

const COLUMNS = ['Applied', 'Pesticide', 'Where'];
const cellStyle = `${FONT}padding:10px 8px;border-bottom:1px solid ${COLORS.border};font-size:14px;line-height:20px;color:${COLORS.text};text-align:left;vertical-align:top;word-break:break-word;`;

function applicationRow(item: ReportedApplication): string {
  const amount = item.amount === null ? '' : amountText(Number(item.amount), item.unit ?? '');
  const lines = (...parts: string[]) => parts.filter(Boolean).join('<br>');
  const cells = [
    escapeEmail(sfDateTime(item.appliedAt)),
    lines(strong(item.product || 'Product not recorded'), escapeEmail(amount || 'Amount not recorded'), small(`EPA Reg. No. ${item.registrationNumber || 'not recorded'}`)),
    lines(strong(item.location?.trim() || 'Address not recorded'), item.crossStreet?.trim() ? escapeEmail(`Near ${item.crossStreet.trim()}`) : '', small(item.zipCode?.trim() || 'No ZIP recorded')),
  ];
  return `<tr>${cells.map(value => `<td class="hhvc-text hhvc-line" style="${cellStyle}">${value}</td>`).join('')}</tr>`;
}

/** `label` is the month, such as "December 2026". */
export function pesticideReportEmail(label: string, applications: readonly ReportedApplication[]): { subject: string; html: string } {
  const count = `${applications.length} application${applications.length === 1 ? '' : 's'}`;
  return {
    subject: `San Francisco pesticide report - ${label}`,
    html: emailPage({
      preview: `${count} recorded in ${label}.`,
      title: `Pesticide applications in ${label}`,
      subtitle: applications.length ? `${count} recorded in San Francisco, oldest first.` : 'None were recorded in San Francisco.',
      body: applications.length
        // A real table, not a layout one, so a screen reader can name each column.
        ? `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="${FONT}border-collapse:collapse;margin:0 0 14px;"><thead><tr>${COLUMNS.map(name => `<th scope="col" class="hhvc-text hhvc-line hhvc-rule" style="${cellStyle}font-weight:700;border-bottom:2px solid ${COLORS.navy};">${name}</th>`).join('')}</tr></thead><tbody>${applications.map(applicationRow).join('')}</tbody></table>`
        : `<p class="hhvc-text" style="margin:0 0 14px;font-size:15px;line-height:22px;color:${COLORS.text};">If this looks wrong, check the PUR Log page.</p>`,
      footer: [
        'Entries marked as mistakes are left out.',
        'Records whose ZIP code and map pin are both outside San Francisco are left out.',
        'Records at a location named TEST or DEMO are left out.',
        'Anything logged or corrected after this email was sent is not in it.',
      ],
    }),
  };
}
