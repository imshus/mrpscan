import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNav } from '@/components/dashboard/BottomNav';
import { MasterNavList } from '@/components/dashboard/masters/MasterNavList';
import { BackgroundPattern } from '@/components/ui/BackgroundPattern';
import { PageHeader } from '@/components/ui/PageHeader';
import type { MasterNavItem } from '@/constants/settingsMasters';
import { screenStyles } from '@/constants/screenLayout';
import { useSettingsAccess } from '@/hooks/useSettingsAccess';
import type { EmployeePermissionKey } from '@/types/employee';

/** Each row, and the permission an employee needs for it. */
const SECTIONS: (MasterNavItem & { permission: EmployeePermissionKey })[] = [
  { id: 'scans', title: 'Tag scan history', subtitle: '', route: '/dashboard/history/scans', permission: 'history_tag' },
  { id: 'wishlist', title: 'Wishlist history', subtitle: '', route: '/dashboard/history/wishlist', permission: 'history_wishlist' },
  { id: 'checkouts', title: 'Checkout history', subtitle: '', route: '/dashboard/history/checkouts', permission: 'history_cart' },
];

/**
 * History, from Settings: three rows — the tags scanned at the counter, what
 * went on the wishlist, and the carts billed — drawn as the Masters page
 * draws its rows (the owner's ask: one card each, the same height). Each row
 * opens its list on a page of its own (app/dashboard/history/), where a scan
 * or a wishlist add opens the tag's details and a checkout its cart. The
 * owner sees the shop's; an employee their own (the server scopes all three).
 */
export default function HistoryScreen() {
  // The owner sees all three. An employee sees the ones their owner ticked
  // under Permissions -> History; the server refuses the rest anyway, so a
  // row they may not open is not shown (owner, 3 Dec 2026).
  const { isEmployee, employee } = useSettingsAccess();
  const sections = useMemo(
    () =>
      isEmployee && employee
        ? SECTIONS.filter((section) => employee.permissions[section.permission] !== false)
        : SECTIONS,
    [isEmployee, employee],
  );

  return (
    <SafeAreaView style={screenStyles.safeArea} edges={['top']}>
      <BackgroundPattern />
      <PageHeader title="History" subtitle="Settings → History" />
      <View style={screenStyles.screenBody}>
        {sections.length > 0 ? (
          <MasterNavList items={sections} />
        ) : (
          <Text style={screenStyles.emptyText}>
            No history has been shared with your account.
          </Text>
        )}
      </View>
      <BottomNav />
    </SafeAreaView>
  );
}
