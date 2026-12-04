import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNav } from '@/components/dashboard/BottomNav';
import { DeleteEmployeeModal } from '@/components/employees/DeleteEmployeeModal';
import { EmployeeCreditsCard } from '@/components/employees/EmployeeCreditsCard';
import { EmployeeInfoCard } from '@/components/employees/EmployeeInfoCard';
import { EmployeePermissionsPreview } from '@/components/employees/EmployeePermissionsPreview';
import { EmployeeProfileHeader } from '@/components/employees/EmployeeProfileHeader';
import { EmployeeScreenHeader } from '@/components/employees/EmployeeScreenHeader';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useSettingsAccess } from '@/hooks/useSettingsAccess';
import { loadEmployeeIntoDraft, useEmployeeDraftStore } from '@/store/employeeDraftStore';
import { useEmployeeStore } from '@/store/employeeStore';
import {
  fetchEmployeeCredits,
  getEmployeeMpin,
  updateEmployeeApi,
  type EmployeeCredits,
} from '@/utils/employeeApi';
import { formatPhoneForDisplay } from '@/utils/employeeCredentials';

export default function EmployeeDetailScreen() {
  const router = useRouter();
  // An employee reads their own record here; every management control is the owner's.
  const { userRole } = useSettingsAccess();
  const isOwner = userRole !== 'employee';
  const { id } = useLocalSearchParams<{ id: string }>();
  const employee = useEmployeeStore((s) => s.employees.find((e) => e.id === id));
  const removeEmployee = useEmployeeStore((s) => s.removeEmployee);
  const updateEmployeeStore = useEmployeeStore((s) => s.updateEmployee);
  const setMode = useEmployeeDraftStore((s) => s.setMode);

  const [showDelete, setShowDelete] = useState(false);
  const [togglingRevoke, setTogglingRevoke] = useState(false);
  // The four digits on the MPIN Manager row: undefined while loading, null
  // when the server has no readable copy. Held in this screen only, and read
  // again on every return, so Update MPIN's new value shows on the way back.
  const [mpin, setMpin] = useState<string | null | undefined>(undefined);
  // What their scanning has used: undefined while loading, null if it
  // could not be read. Read again on every return, so a scan run since
  // shows without reopening the record.
  const [credits, setCredits] = useState<EmployeeCredits | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      if (!isOwner || !id) return undefined;
      let active = true;
      void getEmployeeMpin(String(id)).then((result) => {
        if (active) setMpin(result.success ? result.mpin : null);
      });
      void fetchEmployeeCredits(String(id)).then((result) => {
        if (active) setCredits(result.success ? result.credits : null);
      });
      return () => {
        active = false;
      };
    }, [id, isOwner]),
  );

  if (!employee) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <EmployeeScreenHeader title="Employee Management" multiline={false} />
      </SafeAreaView>
    );
  }

  const startEdit = (target: 'profile' | 'permissions') => {
    loadEmployeeIntoDraft(employee);
    setMode('edit', employee.id);

    if (target === 'profile') {
      router.push('/dashboard/employees/add' as Href);
    } else {
      router.push('/dashboard/employees/permissions' as Href);
    }
  };

  const openUpdateMpin = () =>
    router.push({
      pathname: '/dashboard/employees/update-mpin',
      params: { id: employee.id },
    } as unknown as Href);

  const handleDelete = async () => {
    try {
      await removeEmployee(employee.id);
      setShowDelete(false);
      router.back();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete employee.';
      Alert.alert('Error', msg);
    }
  };

  const handleToggleRevoke = async (newValue: boolean) => {
    if (togglingRevoke) return;
    setTogglingRevoke(true);
    try {
      const result = await updateEmployeeApi(employee.id, { isActive: newValue });
      if (result.success) {
        updateEmployeeStore(employee.id, { isActive: newValue });
      } else {
        Alert.alert('Error', result.error || 'Failed to update account status.');
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update account status.';
      Alert.alert('Error', msg);
    } finally {
      setTogglingRevoke(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <EmployeeScreenHeader title="Employee Management" multiline={false} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <EmployeeProfileHeader
          employee={employee}
          onEdit={isOwner ? () => startEdit('profile') : undefined}
          onDelete={isOwner ? () => setShowDelete(true) : undefined}
        />

        <EmployeeInfoCard
          title="EMPLOYEE DETAILS"
          rows={[
            { label: 'Name', value: employee.fullName },
            { label: 'Phone No.', value: formatPhoneForDisplay(employee.phone) },
          ]}
        />

        {/* The MPIN the employee signs in with, as the owner set it. Only the
            owner can read or change it; an employee viewing their own record
            does not get this card. */}
        {isOwner ? (
          <EmployeeInfoCard
            title="MPIN MANAGER"
            actionLabel="Employee MPIN"
            actionValue={mpin === undefined ? '…' : mpin ?? '—'}
            onActionEdit={openUpdateMpin}
            actionEditLabel="Edit MPIN"
          />
        ) : null}

        <EmployeePermissionsPreview onEdit={isOwner ? () => startEdit('permissions') : undefined} />

        {/* What this employee's scanning has cost; the owner's view only. */}
        {isOwner ? (
          <EmployeeCreditsCard
            credits={credits}
            onPress={() =>
              router.push({
                pathname: '/dashboard/employees/credits',
                params: { id: employee.id },
              } as unknown as Href)
            }
          />
        ) : null}

        {isOwner ? (
        <View style={styles.revokeSection}>
          <View style={styles.revokeCard}>
            <View style={styles.revokeInfo}>
              <Text style={styles.revokeCardTitle}>
                {employee.isActive === false ? 'Account Revoked' : 'Active Account'}
              </Text>
              <Text style={styles.revokeCardDesc}>
                {employee.isActive === false
                  ? 'This employee cannot log in.'
                  : 'Employee can log in and use the app.'}
              </Text>
            </View>
            <Switch
              value={employee.isActive !== false}
              onValueChange={handleToggleRevoke}
              disabled={togglingRevoke}
              trackColor={{ false: Colors.border, true: Colors.metalGold }}
            />
          </View>
        </View>
        ) : null}
      </ScrollView>

      <BottomNav />

      <DeleteEmployeeModal
        visible={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={handleDelete}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.screenHorizontal,
    paddingBottom: 120,
  },
  revokeSection: {
    marginTop: 24,
  },
  revokeTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  revokeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
  },
  revokeInfo: {
    flex: 1,
    paddingRight: 16,
  },
  revokeCardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 4,
  },
  revokeCardDesc: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
});
