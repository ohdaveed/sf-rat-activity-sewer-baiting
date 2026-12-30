import { expect, it } from 'bun:test';
import { emailImageName, lightOnly } from './email-images';
import { emailSamples } from './email-samples';

it('numbers the pictures in list order', () => {
  expect([emailImageName(0, 'baiting-request'), emailImageName(12, 'pestec-mosquito')]).toEqual(['01-baiting-request.webp', '13-pestec-mosquito.webp']);
});

it('turns off the dark colors in every sample', () => {
  const samples = emailSamples(new Date('2026-12-20T20:00:00Z'));
  expect(samples.some(({ html }) => html.includes('prefers-color-scheme'))).toBe(true);
  for (const { html } of samples) expect(lightOnly(html)).not.toContain('prefers-color-scheme');
});
