import { sfDateTime } from './activity-row';
import { formatFullDay } from './dates';
import { banner, emailPage, escapeEmail, html, infoGrid, levelPill, pill, placeCells, strong } from './email-layout';
import { officeContact } from './office-contact';
import { noticeMessage, repeatBanner, stagesFound, type TreatmentFailure } from './treatment-failures';

export type NoticeDetails = {
  /** Entered after the visit. */
  backdated: boolean;
  /** What SFDPH applied. Empty means none. `registration` and `appliedAt` are '' when not recorded. */
  pesticides: ReadonlyArray<{ text: string; registration: string; appliedAt: string }>;
  /** The signed map picture for the catch basin's pin, from emailMapImage. */
  mapImage?: string | null;
};

const pesticideLines = ({ text, registration, appliedAt }: NoticeDetails['pesticides'][number]) => [
  strong(text),
  registration && escapeEmail(`EPA Reg. No. ${registration}`),
  appliedAt && escapeEmail(`Applied ${sfDateTime(appliedAt)}`),
].filter(Boolean).join('<br>');

/**
 * The email that tells Pestec about one treatment failure (design 6). Only the place, the finding and our pesticide, each from a
 * named field: never the technician, staff notes or a link into the staff app.
 */
export function failureNoticeEmail(failure: TreatmentFailure, { backdated, pesticides, mapImage }: NoticeDetails, repeats: readonly string[]): { subject: string; html: string } {
  const message = noticeMessage(failure);
  const day = formatFullDay(failure.dateObserved);
  return {
    subject: message.subject,
    html: emailPage({
      preview: `Mosquito ${stagesFound(failure)} found at ${failure.location}${day ? ` on ${day}` : ''}. No reply is needed.`,
      title: message.heading,
      subtitle: `${message.summary} ${message.note}`,
      banner: banner(html(repeatBanner(repeats).map(line => `<strong>&#9888; ${escapeEmail(line)}</strong>`).join('<br>')), 'amber'),
      body: infoGrid([
        ...placeCells({ ...failure, mapImage }),
        ['Date Observed', html([day && strong(day), backdated && pill('Backdated Entry')].filter(Boolean).join('<br>'))],
        ['Pesticide Applied by DPH', pesticides.length ? html(pesticides.map(pesticideLines).join('<br>')) : 'None'],
        ['Life Stages Observed', `Mosquito ${stagesFound(failure)} in catch basin water`],
        ['Standing Water', 'Yes, in the catch basin'],
        // The value already says the level. Only High gets the red pill as well.
        ['Mosquito Level', failure.level && html([strong(failure.level), /^high/i.test(failure.level.trim()) && levelPill(failure.level)].filter(Boolean).join('<br>'))],
        ['Photos', failure.photos.length ? `${failure.photos.length} attached` : 'None'],
      ]),
      footer: officeContact(),
    }),
  };
}
