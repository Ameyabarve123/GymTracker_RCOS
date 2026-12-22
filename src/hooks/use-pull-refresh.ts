import { useCallback, useState } from 'react';

/**
 * Shows the pull-to-refresh spinner only for a pull. Background updates stay quiet, so the
 * screen does not jump when data refreshes by itself.
 */
export function usePullRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    refetch()
      .catch(() => {})
      .then(() => setRefreshing(false));
  }, [refetch]);

  return { refreshing, onRefresh };
}
