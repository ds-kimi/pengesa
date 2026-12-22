import { useCallback, useMemo, useRef, useState } from 'react';
import type { answer } from '../../lib/check/answer.ts';
import type { Answer, Setting } from '../../lib/check/types.ts';

type Answerer = typeof answer;

/**
 * The detector is fetched when the visitor comes near the form, not with the page. Until it
 * is there, the last answer stays: the first one was worked out during the build.
 */
export function useAnswer(still: Answer, value: string, setting: Setting) {
  const [answerer, setAnswerer] = useState<{ run: Answerer }>();
  const [failed, setFailed] = useState(false);
  const loading = useRef(false);

  const load = useCallback(() => {
    if (loading.current) return;
    loading.current = true;
    import('../../lib/check/answer.ts').then(
      (module) => {
        setFailed(false);
        setAnswerer({ run: module.answer });
      },
      () => {
        loading.current = false;
        setFailed(true);
      },
    );
  }, []);

  const { way, dialect } = setting;
  const result = useMemo(
    () => answerer?.run(value, { way, dialect }) ?? still,
    [answerer, value, way, dialect, still],
  );
  return { result, failed, load };
}
