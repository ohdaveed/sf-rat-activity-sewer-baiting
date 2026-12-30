import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// The named text sizes in each app's tailwind.config.ts. Without this list, tailwind-merge takes `text-label-lg` for a
// text color, so joining it with `text-on-primary` drops one of them. utils.test.ts checks the list against both apps.
export const TEXT_SIZES = ['display-lg', 'headline-lg', 'headline-md', 'headline-sm', 'body-lg', 'body-md', 'body-sm', 'label-lg', 'label-md', 'label-sm', 'mono-sm'];

// `min-h-tap` and `min-w-tap` too. Without them a button asked to be taller, `min-h-14`, kept both heights and stayed 44px.
// `space-y-*` with a named step too, so a page can change the space between the blocks in `Loading`.
const twMerge = extendTailwindMerge({
  extend: { classGroups: { 'space-y': [{ 'space-y': ['xs', 'sm', 'md', 'lg', 'xl', '2xl'] }], 'font-size': [{ text: TEXT_SIZES }], 'min-h': [{ 'min-h': ['tap'] }], 'min-w': [{ 'min-w': ['tap'] }] } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
