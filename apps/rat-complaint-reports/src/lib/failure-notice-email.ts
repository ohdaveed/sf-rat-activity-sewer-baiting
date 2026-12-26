import { sfDateTime } from './activity-row';
import { formatFullDay } from './dates';
import { banner, emailPage, escapeEmail, factList, html, levelPill, photoGallery, pill, placeCells, strong, wideMap, type EmailPhoto } from './email-layout';
import { emailPhotos } from './email-photos';
import { officeContact } from './office-contact';
import { noticeMessage, repeatBanner, stagesFound, type TreatmentFailure } from './treatment-failures';

export type NoticeDetails = {
  /** Entered after the visit. */
  backdated: boolean;
  /** What SFDPH applied. Empty means none. `registration` and `appliedAt` are '' when not recorded. */
  pesticides: ReadonlyArray<{ text: string; registration: string; appliedAt: string }>;
  /** The signed map picture for the catch basin's pin, from emailMapImage. */
  mapImage?: string | null;
  /** Small pictures to show in place of the failure's own photos. Only the Email samples set it, to a grey box. */
  samplePhotos?: readonly EmailPhoto[];
};

const pesticideLines = ({ text, registration, appliedAt }: NoticeDetails['pesticides'][number]) => [
  strong(text),
  registration && escapeEmail(`EPA Reg. No. ${registration}`),
  appliedAt && escapeEmail(`Applied ${sfDateTime(appliedAt)} PT`),
].filter(Boolean).join('<br>');

/**
 * The email that tells Pestec about one treatment failure (design 6). Only the place, the finding and our pesticide, each from a
 * named field: never the technician, staff notes, a link into the staff app, or the notice number, which starts "TF" for
 * treatment failure, a word this email does not use.
 */
export function failureNoticeEmail(failure: TreatmentFailure, { backdated, pesticides, mapImage, samplePhotos }: NoticeDetails, repeats: readonly string[]): { subject: string; html: string } {
  const message = noticeMessage(failure);
  const day = formatFullDay(failure.dateObserved);
  const place = { ...failure, mapImage };
  const count = failure.photos.length;
  const photos = photoGallery(samplePhotos ?? emailPhotos(failure.photos), `Photos (${count})`, `${count} ${count === 1 ? 'photo' : 'photos'} taken by Department staff during the site visit, also attached to this email.`);
  return {
    subject: message.subject,
    html: emailPage({
      preview: `Mosquito ${stagesFound(failure)} found at ${failure.location}${day ? ` on ${day}` : ''}. No reply is needed.`,
      title: message.heading,
      subtitle: `${message.summary} ${message.note}`,
      banner: banner(html(repeatBanner(repeats).map(line => `<strong>&#9888; ${escapeEmail(line)}</strong>`).join('<br>')), 'amber'),
      body: wideMap(place) + factList([
        ...placeCells(place, undefined, false),
        ['Date Observed', html([day && strong(day), backdated && pill('Logged after the visit')].filter(Boolean).join('<br>'))],
        ['Pesticide Applied by DPH', pesticides.length ? html(pesticides.map(pesticideLines).join('<br>')) : 'None'],
        ['Life Stages Observed', `Mosquito ${stagesFound(failure)} in catch basin water`],
        ['Standing Water', 'Yes, in the catch basin'],
        // Said once: High as the red pill, any other level in bold.
        ['Mosquito Level', failure.level && html(/^high/i.test(failure.level.trim()) ? levelPill(failure.level) : strong(failure.level))],
        ['Photos', photos ? '' : count ? `${count} attached` : 'None'],
      ]) + photos,
      footer: officeContact(),
      seal: true,
    }),
  };
}
