import { useEffect, useRef, useState } from 'react';

/** A search box whose words are kept in the page address, so Back and reload bring them back. The address follows after a short pause. */
export function useSearchText(saved: string, save: (text: string | undefined) => void) {
  const [text, setText] = useState(saved);
  const sent = useRef(saved);
  // The address changed by itself, not by typing here.
  useEffect(() => {
    if (saved !== sent.current) setText(saved);
    sent.current = saved;
  }, [saved]);
  useEffect(() => {
    const next = text.trim();
    if (next === sent.current) return;
    const timer = setTimeout(() => { sent.current = next; save(next || undefined); }, next ? 300 : 0);
    return () => clearTimeout(timer);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return [text, setText] as const;
}
