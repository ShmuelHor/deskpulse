import { useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';

interface Fit {
  /** Goes on the element whose content must fit. */
  readonly ref: (element: HTMLElement | null) => void;
  /** 0 is the fullest content; each level up shows less. */
  readonly level: number;
}

/**
 * Picks the fullest of `levels` contents that fits its box, by measuring before paint, so no
 * geometry is guessed and wrapped lines are counted (DESIGN §6: a widget never cuts its
 * content). Starts over when `inputs` (compared by identity), the box or the fonts change.
 */
export function useFit(levels: number, inputs: unknown): Fit {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [box, setBox] = useState('');
  const [fit, setFit] = useState({ inputs, box, level: 0 });
  const current = fit.inputs === inputs && fit.box === box;
  const level = current ? fit.level : 0;

  useEffect(() => {
    if (element === null) {
      return;
    }
    let fontLoads = 0;
    // Rendered at once: these callbacks run before the paint, and a later render would show
    // one frame of content that does not fit.
    const measure = (): void =>
      flushSync(() => setBox(`${element.clientWidth}x${element.clientHeight}x${fontLoads}`));
    const onFonts = (): void => {
      fontLoads += 1;
      measure();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    document.fonts?.addEventListener('loadingdone', onFonts);
    return (): void => {
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', onFonts);
    };
  }, [element]);

  useLayoutEffect(() => {
    if (element === null) {
      return;
    }
    if (element.scrollHeight > element.clientHeight && level < levels - 1) {
      setFit({ inputs, box, level: level + 1 });
    } else if (!current) {
      setFit({ inputs, box, level });
    }
  });

  return { ref: setElement, level };
}
