import { formatFullDay } from './dates';
import { emailClosing, emailPage, type EmailPlace, escapeEmail, paragraph, withLinkColor } from './email-layout';
import { mapLines, spotInWords } from './email-map';
import { STREET_SIDES } from './pest-details';
import type { RepeatBasin } from './repeat-basins';
import { stagesFound } from './treatment-failures';

/**
 * The courtesy notice Pestec gets when we find larvae or pupae in a public catch basin. It is only for their information:
 * it never asks them to treat or gives a date. Built from named fields, so staff names, notes and complaints can't slip in.
 */
export type NoticeInput = Required<{ [Key in keyof EmailPlace]: EmailPlace[Key] }> & {
  /** YYYY-MM-DD */
  dateObserved: string;
  lifeStages: string[];
  level: string;
  photoCount: number;
  /** Entered after the visit. */
  backdated: boolean;
  /** What SFDPH applied. Empty means none. `registration` and `appliedAt` are '' when not recorded. */
  pesticides: ReadonlyArray<{ text: string; registration: string; appliedAt: string }>;
  repeats: ReadonlyArray<Pick<RepeatBasin, 'place' | 'times' | 'days'>>;
};

const SF_TIME = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const small = 'font-size:14px;line-height:20px;';
const value = (html: string) => `<p style="margin:0;font-size:16px;line-height:24px;font-weight:600;word-break:break-word;">${html}</p>`;
const detail = (html: string) => `<p style="margin:0;font-size:16px;line-height:24px;word-break:break-word;">${html}</p>`;

/** A small label above its value. The colon keeps them apart when the email is copied or read as plain text. */
const fact = (label: string, html: string) => (html ? `<p style="margin:0;${small}color:#4a5261;">${escapeEmail(label)}: </p>${html}` : '');
/** Facts that belong together, one under another. */
const stack = (...facts: string[]) => facts.filter(Boolean).join('<div style="height:12px;line-height:12px;">&nbsp;</div>');

/** Side by side, and one above the other on a phone. Outlook on Windows keeps them side by side. */
const pair = (left: string, right: string) => `<tr>${[left, right].map(cell =>
  `<td class="notice-col" width="50%" valign="top" style="padding:0 16px 20px 0;">${cell}</td>`).join('')}</tr>`;
const STACK = '<style>@media only screen and (max-width:600px){.notice-col{display:block !important;width:100% !important;box-sizing:border-box !important;}}</style>';

/** The space between the title and the details for a location that keeps coming back. */
function repeatAlert({ place, times, days }: NoticeInput['repeats'][number], dateObserved: string, nameCorner: boolean) {
  const before = days.filter(day => day < dateObserved).at(-1);
  const corner = nameCorner ? `, ${spotInWords(place).toLowerCase()}` : '';
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;"><tr>'
    + '<td bgcolor="#fff1d2" style="background-color:#fff1d2;color:#5c4100;padding:14px 18px;border-left:6px solid #d97706;font-size:16px;line-height:24px;">'
    + `<strong><span aria-hidden="true">&#9888;&#65038;</span> Repeat Activity Location${escapeEmail(corner)} — ${times} detections in the past 12 months</strong>`
    + `${before ? ` (Last observed: ${formatFullDay(before)})` : ''}<br>Dates found: ${days.map(formatFullDay).join('; ')}</td></tr></table>`;
}

const pesticideLines = ({ text, registration, appliedAt }: NoticeInput['pesticides'][number]) => value(escapeEmail(text))
  + (registration ? detail(`EPA Reg. No. ${escapeEmail(registration)}`) : '')
  + (appliedAt ? detail(`Applied ${SF_TIME.format(new Date(appliedAt)).replace(/\u202f/g, ' ')}`) : '');

export function mosquitoNotice(input: NoticeInput): { subject: string; html: string } {
  const location = input.location?.trim() ?? '';
  const corners = STREET_SIDES.filter(side => (input.exactSpot ?? '').toLowerCase().includes(side.toLowerCase()));
  const basins = corners.length > 1;
  const subject = `Mosquito Activity Detected in Catch Basin${basins ? 's' : ''}${location ? ` at ${location}` : ''}`;
  const day = formatFullDay(input.dateObserved);
  const stages = stagesFound(input);
  const [link = '', ...coordinates] = mapLines(input.latitude, input.longitude).split('<br>');
  const text = (raw: string | null | undefined) => (raw?.trim() ? value(escapeEmail(raw.trim())) : '');
  const applied = input.pesticides.length ? input.pesticides.map(pesticideLines).join('<div style="height:8px;line-height:8px;">&nbsp;</div>') : value('None');

  const html = emailPage({
    preview: `Mosquito ${stages}${day ? ` seen ${day}` : ''}. ${input.pesticides.length ? 'SFDPH applied pesticide' : 'No pesticide applied'}. No action is needed.`,
    title: subject,
    body: STACK
      + paragraph('Hello Pestec team,')
      + paragraph(`This is a courtesy notice for your records. No action or reply is needed. ${basins ? 'These catch basins are' : 'This catch basin is'} on your monthly treatment route.`)
      + input.repeats.map(repeat => repeatAlert(repeat, input.dateObserved, input.repeats.length > 1)).join('')
      + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0;">'
      + pair(
        fact('Address', text(location)) + (link ? detail(withLinkColor(link)) : ''),
        stack(fact('Where exactly', text(spotInWords(input.exactSpot))), fact('Coordinates', text(coordinates.join('')))),
      )
      + pair(fact('Cross street', text(input.crossStreet)), fact('ZIP code', text(input.zipCode)))
      + pair(
        fact('Date observed', text(day)) + (input.backdated ? `<p style="margin:4px 0 0;${small}"><span style="border:1px solid #043578;border-radius:12px;padding:1px 8px;background-color:#ffffff;color:#043578;">Backdated Entry</span></p>` : ''),
        fact('Pesticide applied by SFDPH', applied),
      )
      + pair(fact('Found', value(`Mosquito ${escapeEmail(stages)}`)), fact('Mosquito level', text(input.level)))
      // Larvae and pupae live only in water.
      + pair(fact('Standing water', value('Yes')), fact('Photos', value(input.photoCount ? `${input.photoCount} attached` : 'None')))
      + '</table>'
      + emailClosing('Thank you. If you have questions, reply to this email.', 'signed'),
  });
  return { subject, html };
}
