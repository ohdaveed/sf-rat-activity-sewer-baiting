import { Badge } from '@project/components/ui/badge';
import { levelTone } from '../lib/status';

/**
 * An activity level in words, such as "High activity". Levels are plain text, not pills.
 * Only the word High is bold, so a supervisor can still find it by scanning a list.
 */
export function LevelText({ level, noun = 'activity', className }: { level: string; noun?: string; className?: string }) {
  const bold = levelTone(level) === 'strong';
  return (
    <Badge tone={level ? 'plain' : 'quiet'} className={className}>
      <span>{bold ? <strong className="font-semibold">{level}</strong> : level}{noun ? ` ${noun}` : ''}</span>
    </Badge>
  );
}
