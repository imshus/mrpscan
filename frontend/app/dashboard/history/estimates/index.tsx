import { useCallback } from 'react';
import { useRouter, type Href } from 'expo-router';

import { HistoryListScreen } from '@/components/history/HistoryListScreen';
import { apiFetchEstimateHistoryPage } from '@/utils/historyApi';
import { estimatePageRow, type HistoryPageRow } from '@/utils/historyFormat';

/**
 * Settings → History → Estimates: every Estimated Invoice sent out (shared,
 * downloaded, emailed or printed), newest first, with the Grand Total it
 * quoted. A tap opens its figures.
 */
export default function EstimateHistoryScreen() {
  const router = useRouter();
  const open = useCallback(
    (row: HistoryPageRow) =>
      router.push({ pathname: '/dashboard/history/estimates/[id]', params: { id: row.id } } as unknown as Href),
    [router],
  );

  return (
    <HistoryListScreen
      title="Estimates"
      fetchPage={apiFetchEstimateHistoryPage}
      toRow={estimatePageRow}
      onOpen={open}
    />
  );
}
