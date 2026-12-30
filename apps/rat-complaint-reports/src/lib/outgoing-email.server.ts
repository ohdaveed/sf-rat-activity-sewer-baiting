import { zite } from './db.server';
import { Email } from 'zitejs/email';
import { PESTEC_APP_ID, STAFF_APP_ID } from '@project/components/lib/app-ids';
import { isHalfChanged } from '@project/components/lib/staging-app-ids';
import { APP_URL, PESTEC_APP_URL } from './app-id';
import { COLORS, FONT } from './email-layout';

/**
 * Every Pestec email goes through here. While the workspace Secrets ZITE_MAILTRAP_API_KEY and
 * ZITE_MAILTRAP_SANDBOX_ID are both set, test mode is on: every email goes only to the "Pestec replies"
 * address in Settings, with a note saying who would have received it. With no such address saved, the
 * Mailtrap sandbox catches it instead and delivers nothing. Delete either secret to turn test mode off. Both apps use this file.
 */

const APP_NAME = 'SF Vector Activity and Treatment Tracker';
const MAILTRAP_SEND_URL = 'https://sandbox.api.mailtrap.io/api/send/';
/** Attachments past this total are listed in the test banner instead of attached. */
const MAX_TEST_ATTACHMENT_BYTES = 4_000_000;
/** A photo that takes longer is listed in the banner too, so one slow file never holds up the email. */
const ATTACHMENT_WAIT_MS = 10_000;

type Attachment = { filename: string; url: string; contentType?: string };

export type OutgoingEmail = {
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  html: string;
  attachments?: Attachment[];
  idempotencyKey?: string;
  /** The app named as the sender in the Mailtrap test inbox. The staff app when left out. */
  appName?: string;
  /** Set by the scheduled emails. An automation has no page, so its own address is neither app's. */
  fromAutomation?: boolean;
};

export type OutgoingResult = { success: boolean; testInbox: boolean; warnings?: string[] };

function mailtrapSettings() {
  const token = process.env.ZITE_MAILTRAP_API_KEY?.trim();
  const sandboxId = process.env.ZITE_MAILTRAP_SANDBOX_ID?.trim();
  return token && sandboxId ? { token, sandboxId } : null;
}

/** True while every email goes to the test address instead of its real recipients. */
export const isEmailTestMode = () => mailtrapSettings() !== null;

/**
 * After a workspace is duplicated, app-ids.ts still names the first workspace's apps until someone changes it, and
 * every link in an email would open the wrong app. This app's own address shows that. It can't show that only one
 * of the two ids was changed, so that is checked first, for the scheduled emails too.
 */
function wrongIds(fromAutomation = false) {
  if (isHalfChanged(STAFF_APP_ID, PESTEC_APP_ID)) return 'only one of the two ids in packages/components/lib/app-ids.ts was changed from staging';
  const own = process.env.ZITE_APP_URL?.trim().replace(/\/+$/, '');
  if (fromAutomation || !own || own === APP_URL || own === PESTEC_APP_URL) return null;
  return `this app is at ${own}, but packages/components/lib/app-ids.ts names other apps`;
}

export async function sendOutgoingEmail(email: OutgoingEmail): Promise<OutgoingResult> {
  const mailtrap = mailtrapSettings();
  const wrong = wrongIds(email.fromAutomation);
  if (wrong) {
    const reason = `Not sent: ${wrong}, so links would open the wrong app.`;
    console.error(reason);
    return { success: false, testInbox: mailtrap !== null, warnings: [reason] };
  }
  if (mailtrap) {
    const address = await testAddress();
    return address ? sendToTestAddress(email, address) : sendToMailtrap(email, mailtrap);
  }
  const result = await Email.send({
    to: email.to,
    cc: email.cc,
    replyTo: email.replyTo,
    subject: email.subject,
    html: email.html,
    attachments: email.attachments,
    idempotencyKey: email.idempotencyKey,
    lang: 'en',
    layout: 'plain',
  });
  return { success: result.success, testInbox: false, warnings: result.warnings };
}

async function testAddress() {
  const { records } = await zite.emailRecipients.findAll({ filters: { recipientType: 'Pestec replies' }, limit: 5 });
  return records.map(record => record.email?.trim()).find((email): email is string => Boolean(email));
}

async function sendToTestAddress(email: OutgoingEmail, address: string): Promise<OutgoingResult> {
  const intended = [...email.to, ...(email.cc ?? [])].join(', ');
  const result = await Email.send({
    to: [address],
    replyTo: address,
    subject: `[Test] ${email.subject}`,
    html: testBanner(`Outside test mode this would go to ${escapeHtml(intended)}.`) + email.html,
    attachments: email.attachments,
    // Its own key, so a later real send is never taken for a repeat of the test.
    idempotencyKey: email.idempotencyKey && `test-${email.idempotencyKey}`,
    lang: 'en',
    layout: 'plain',
  });
  return { success: result.success, testInbox: true, warnings: result.warnings };
}

const testBanner = (note: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="hhvc-amber" bgcolor="${COLORS.amberBg}" style="${FONT}padding:10px 12px;background-color:${COLORS.amberBg};color:${COLORS.amberText};font-size:14px;line-height:20px;"><strong>Test email.</strong> ${note}</td></tr></table><div style="height:16px;line-height:16px;">&nbsp;</div>`;

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function loadAttachments(list: Attachment[]) {
  const attached: Array<{ filename: string; content: string; type: string; disposition: 'attachment' }> = [];
  const skipped: string[] = [];
  let total = 0;
  for (const file of list) {
    try {
      const response = await fetch(file.url, { signal: AbortSignal.timeout(ATTACHMENT_WAIT_MS) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = await response.arrayBuffer();
      if (total + buffer.byteLength > MAX_TEST_ATTACHMENT_BYTES) { skipped.push(file.filename); continue; }
      total += buffer.byteLength;
      attached.push({
        filename: file.filename,
        content: toBase64(buffer),
        type: file.contentType || response.headers.get('content-type') || 'application/octet-stream',
        disposition: 'attachment',
      });
    } catch (error) {
      console.warn(`Test email: could not attach ${file.filename}.`, error);
      skipped.push(file.filename);
    }
  }
  return { attached, skipped };
}

async function sendToMailtrap(email: OutgoingEmail, mailtrap: { token: string; sandboxId: string }): Promise<OutgoingResult> {
  const { attached, skipped } = await loadAttachments(email.attachments ?? []);
  const skippedNote = skipped.length ? ` Not attached in this test copy: ${escapeHtml(skipped.join(', '))}.` : '';
  const banner = testBanner(`Caught by the Mailtrap test inbox and not delivered to anyone.${skippedNote}`);
  const response = await fetch(`${MAILTRAP_SEND_URL}${encodeURIComponent(mailtrap.sandboxId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${mailtrap.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: { email: 'pestec-test@example.com', name: `${email.appName ?? APP_NAME} (test)` },
      to: email.to.map(address => ({ email: address })),
      ...(email.cc?.length ? { cc: email.cc.map(address => ({ email: address })) } : {}),
      ...(email.replyTo ? { reply_to: { email: email.replyTo } } : {}),
      subject: `[Test] ${email.subject}`,
      html: banner + email.html,
      ...(attached.length ? { attachments: attached } : {}),
      category: 'Pestec test',
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error(`Mailtrap test send failed (HTTP ${response.status}). Check ZITE_MAILTRAP_API_KEY and ZITE_MAILTRAP_SANDBOX_ID.`, detail.slice(0, 500));
    return { success: false, testInbox: true, warnings: [`Mailtrap returned HTTP ${response.status}`] };
  }
  return { success: true, testInbox: true, warnings: skipped.length ? [`Not attached: ${skipped.join(', ')}`] : undefined };
}
