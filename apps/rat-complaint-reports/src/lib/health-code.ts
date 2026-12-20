// San Francisco Health Code, Article 11 (Nuisances). Text checked against
// https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_health/0-0-0-1890 on 2026-12-20.
// Each label is stored as-is in the "Health Code Findings" field of Sewer Baiting Requests.

export const ARTICLE_11_URL = 'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_health/0-0-0-1890';
export const SECTION_581_URL = 'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_health/0-0-0-1903';
export const SECTION_596_URL = 'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_health/0-0-0-1946';

export const healthCodeFindings = [
  '581(b)(7) Pest harborage or infestation',
  '581(b)(8) Insect harborage or infestation',
  '581(b)(1) Garbage, filth or food waste',
  '581(b)(3) Litter or combustible trash',
  '581(b)(2) Weeds or vegetation overgrowth',
  '581(b)(4) Unsanitary building or structure',
  '581(b)(5) Animal excrement or urine',
] as const;
export type HealthCodeFinding = typeof healthCodeFindings[number];

/** One line from the code for each finding, paraphrased closely enough to recognise on site. */
export const healthCodeFindingHelp: Record<HealthCodeFinding, string> = {
  '581(b)(7) Pest harborage or infestation': 'Any pest harborage or infestation (the list is "including but not limited to" pigeons, skunks, raccoons, opossums and snakes).',
  '581(b)(8) Insect harborage or infestation': 'Noxious insects, including cockroaches, bed bugs, fleas, houseflies and mosquitoes.',
  '581(b)(1) Garbage, filth or food waste': 'Filth, garbage, spoiled food or waste not set out for collection under Sec. 283.',
  '581(b)(3) Litter or combustible trash': 'Waste paper, litter or combustible trash not set out for collection under Sec. 283.',
  '581(b)(2) Weeds or vegetation overgrowth': 'Accumulated hay, grass, straw, weeds or vegetation overgrowth.',
  '581(b)(4) Unsanitary building or structure': 'A building, structure or part of one found to be unsanitary.',
  '581(b)(5) Animal excrement or urine': 'Material that is, or is contaminated by, animal or human excrement or urine.',
};

/** Findings to suggest from what the technician recorded. The technician still decides. */
export function suggestedFindings(pests: readonly string[], signs: readonly string[]): HealthCodeFinding[] {
  const suggested: HealthCodeFinding[] = [];
  if (pests.some(pest => pest === 'Rats' || pest === 'Mice') || signs.some(sign => ['Burrows', 'Live Rodent', 'Rub Marks', 'Gnawing'].includes(sign))) suggested.push('581(b)(7) Pest harborage or infestation');
  if (pests.includes('Cockroaches')) suggested.push('581(b)(8) Insect harborage or infestation');
  if (signs.includes('Droppings')) suggested.push('581(b)(5) Animal excrement or urine');
  return suggested;
}

/** "581(b)(7) Pest harborage…" → "Sec. 581(b)(7)". */
export const findingCite = (finding: string) => `Sec. ${finding.split(' ')[0]}`;
export const findingTitle = (finding: string) => finding.split(' ').slice(1).join(' ');
