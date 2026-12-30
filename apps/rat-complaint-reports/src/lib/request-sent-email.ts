import { APP_URL } from './app-id';
import { requestTitle } from './baiting-request-email';
import { banner, emailButton, emailPage, html, infoGrid, placeCells, strong, type EmailPlace } from './email-layout';

/** Tells staff a baiting request went to Pestec. It has none of Pestec's buttons, so nobody on staff can confirm receipt by mistake. */
export function requestSentEmail({ requestId, requestNumber, address, where, treat, instruction, sentBy, due, isUpdate, different }: {
  requestId: string; requestNumber: string; address: string; where: EmailPlace;
  /** Such as "1 tree well burrow, 2 sewer manholes", or '' for an area request, which has an instruction. */
  treat: string; instruction: string; sentBy: string;
  /** The day Pestec should finish by, or '' when the request has no link. */
  due: string; isUpdate: boolean;
  /** Why Pestec is asked again. '' on a first request. */
  different: string;
}): { subject: string; html: string } {
  const title = `${requestTitle(isUpdate, different)} sent to Pestec`;
  return {
    subject: `${title} - ${address || requestNumber}`,
    html: emailPage({
      preview: `${requestNumber}${due ? `, due ${due}` : ''}.`,
      title,
      subtitle: 'You will get another email when Pestec confirms receipt.',
      banner: due ? banner(html(`Pestec should treat and report by ${strong(due)}.`)) : '',
      body: infoGrid([
        ...placeCells(where),
        ['To Treat', treat || instruction],
        ['Request Number', requestNumber],
        ['Sent By', sentBy],
      ]) + emailButton(`${APP_URL}/baiting-requests/${encodeURIComponent(requestId)}`, 'Open this request'),
      footer: ['For staff only.', 'You get this email because you sent the request or are on the Technician emails list in Settings.'],
    }),
  };
}
