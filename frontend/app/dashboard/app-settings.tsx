import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNav } from '@/components/dashboard/BottomNav';
import { MasterNavList } from '@/components/dashboard/masters/MasterNavList';
import { BackgroundPattern } from '@/components/ui/BackgroundPattern';
import { PageHeader } from '@/components/ui/PageHeader';
import { screenStyles } from '@/constants/screenLayout';
import { useRequireSettingsAccess, useSettingsAccess } from '@/hooks/useSettingsAccess';

/**
 * The profile menu's Settings tile: Dashboard Settings, Masters and
 * Employee, each shown only to someone allowed to open it.
 */
export default function AppSettingsScreen() {
  const allowed = useRequireSettingsAccess('settings');
  const { visibleSubItems } = useSettingsAccess();
  if (!allowed) return null;

  return (
    <SafeAreaView style={screenStyles.safeArea} edges={['top']}>
      <BackgroundPattern />
      <PageHeader title="Settings" />
      <View style={screenStyles.screenBody}>
        <MasterNavList
          items={visibleSubItems.map((item) => ({
            id: item.id,
            title: item.title,
            subtitle: '',
            route: item.route ?? '',
          }))}
        />
      </View>
      <BottomNav />
    </SafeAreaView>
  );
}
