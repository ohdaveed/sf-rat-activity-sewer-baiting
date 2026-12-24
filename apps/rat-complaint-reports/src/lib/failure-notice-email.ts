import { formatFullDay } from './dates';
import { emailClosing, emailPage, factRows, keyPanel, paragraph, placeFacts, placeLines, sectionTitle } from './email-layout';
import { noticeMessage, noticeRows, stagesFound, type TreatmentFailure } from './treatment-failures';

/** The email that tells Pestec about one treatment failure. */
export function failureNoticeEmail(failure: TreatmentFailure, repeats: readonly string[]): { subject: string; html: string } {
  const message = noticeMessage(failure);
  const facts = noticeRows(failure, repeats);
  const headline = `Mosquito ${stagesFound(failure)} found`;
  const html = emailPage({
    preview: `${headline} at ${failure.location}${failure.dateObserved ? ` on ${formatFullDay(failure.dateObserved)}` : ''}. No reply is needed.`,
    title: message.heading,
    body: message.paragraphs.map(paragraph).join('')
      + keyPanel({ label: failure.dateObserved ? `Seen on ${formatFullDay(failure.dateObserved)}` : 'Date not recorded', headline, lines: [placeLines(failure)] })
      + sectionTitle('Details')
      + factRows([...placeFacts(failure), ...facts])
      + emailClosing(message.closing, 'signed'),
  });
  return { subject: message.subject, html };
}
