import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { toDateKey } from '@/lib/date';

/**
 * Today's date key, kept correct while the app stays open past midnight. The tabs never unmount,
 * so reading the date once would leave them showing yesterday.
 */
export function useToday(): string {
  const [today, setToday] = useState(() => toDateKey());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    function update() {
      const now = new Date();
      setToday(toDateKey(now));
      const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      clearTimeout(timer);
      timer = setTimeout(update, nextDay.getTime() - now.getTime() + 1000);
    }

    update();
    // Timers pause while the app is in the background, so check again on return.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return today;
}
