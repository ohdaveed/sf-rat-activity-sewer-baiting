import { Client } from '@notionhq/client';
import { integrations } from 'zitejs/integrations';
import type { Notice } from './event-summary';

const NOTICES_PAGE_ID = '4418c7ab-9d65-8149-b9f0-d8692843867e';
const PACIFIC_TIME = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  dateStyle: 'medium',
  timeStyle: 'short',
});

export async function appendNotice(notice: Notice) {
  const { accessToken } = await integrations.get('notion');
  const notion = new Client({ auth: accessToken });
  const timestamp = PACIFIC_TIME.format(new Date(notice.timestamp)) + ' PT';
  await notion.blocks.children.append({
    block_id: NOTICES_PAGE_ID,
    children: [{
      object: 'block',
      type: 'bulleted_list_item',
      bulleted_list_item: {
        rich_text: [
          { type: 'text', text: { content: `${notice.kind} #${notice.number} · ${notice.action} · ` } },
          { type: 'text', text: { content: notice.title, link: { url: notice.url } } },
          { type: 'text', text: { content: ` · @${notice.actor} · ${timestamp}` } },
        ],
      },
    }],
  });
  return { saved: true };
}
