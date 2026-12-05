import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNav } from '@/components/dashboard/BottomNav';
import { EmployeeScreenHeader } from '@/components/employees/EmployeeScreenHeader';
import { GradientView } from '@/components/ui/GradientView';
import { MatrixCheckboxRow } from '@/components/settings/MatrixCheckboxRow';
import { GOLD_MATRIX_SECTIONS } from '@/constants/dashboardMatrices';
import { Colors, Gradients, Radius, Spacing } from '@/constants/theme';
import { transferForPhone, useEmployeeDraftStore, verifiedPhoneToken } from '@/store/employeeDraftStore';
import { useEmployeeStore } from '@/store/employeeStore';
import type { EmployeePermissionKey } from '@/types/employee';
import { useEmployeeNoticeStore } from '@/store/employeeNoticeStore';
import {
  createEmployeeWithMpin,
  EMPLOYEE_ERROR_CODES,
  fetchEmployees,
  updateEmployeeApi,
} from '@/utils/employeeApi';
import {
  isMpinPairValid,
  normalizeIndianPhone,
  OWN_NUMBER_MESSAGE,
  PHONE_TAKEN_MESSAGE,
} from '@/utils/employeeCredentials';

const ACCENT_GOLD = Colors.metalGold;

/**
 * One permission group: a gold band naming what it governs, which opens onto
 * its own rows. Closed, the four bands read as a list of what can be granted
 * — which is what the mockup shows on arriving.
 */
function PermissionGroup({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <View style={styles.group}>
      <Pressable onPress={onToggle} style={styles.groupHeader}>
        <Text style={styles.groupTitle}>{title}</Text>
        {open ? (
          <ChevronDown size={16} color={ACCENT_GOLD} />
        ) : (
          <ChevronRight size={16} color={ACCENT_GOLD} />
        )}
      </Pressable>
      {open ? <View style={styles.groupBody}>{children}</View> : null}
    </View>
  );
}

export default function EmployeePermissionsScreen() {
  const router = useRouter();
  const draft = useEmployeeDraftStore((s) => s.draft);
  const permissions = draft.permissions;
  const togglePermission = useEmployeeDraftStore((s) => s.togglePermission);
  const setPermissions = useEmployeeDraftStore((s) => s.setPermissions);
  const mode = useEmployeeDraftStore((s) => s.mode);
  const editEmployeeId = useEmployeeDraftStore((s) => s.editEmployeeId);
  const credentials = useEmployeeDraftStore((s) => s.credentials);
  const setTakenPhone = useEmployeeDraftStore((s) => s.setTakenPhone);
  const setOwnPhone = useEmployeeDraftStore((s) => s.setOwnPhone);
  const resetDraft = useEmployeeDraftStore((s) => s.resetDraft);
  const phoneVerification = useEmployeeDraftStore((s) => s.phoneVerification);
  const setPhoneVerification = useEmployeeDraftStore((s) => s.setPhoneVerification);
  const phoneTransfer = useEmployeeDraftStore((s) => s.phoneTransfer);
  const updateEmployee = useEmployeeStore((s) => s.updateEmployee);
  const setEmployees = useEmployeeStore((s) => s.setEmployees);

  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // The number turned out to be one that cannot be taken after all (it
  // changed hands between the check on Add and this create): the way back to
  // change it.
  const [phoneRefused, setPhoneRefused] = useState(false);
  const [rateOptionError, setRateOptionError] = useState<string | null>(null);

  const toggle = (key: EmployeePermissionKey) => togglePermission(key);
  /** A permission set outright rather than flipped: the history scope radio. */
  const setPermission = (key: EmployeePermissionKey, value: boolean) =>
    setPermissions({ ...permissions, [key]: value });
  // One group open at a time keeps the whole set in view.
  const toggleGroup = (name: string) => setOpenGroup((current) => (current === name ? null : name));

  const resolveRateOption = () => {
    const allowRtgs = permissions.scan_rate_rtgs;
    const allowCash = permissions.scan_rate_cash;
    if (allowRtgs && allowCash) return 'both' as const;
    if (allowRtgs) return 'rtgs' as const;
    if (allowCash) return 'cash' as const;
    return null;
  };

  const applyRateOption = (option: 'rtgs' | 'cash' | 'both') => {
    setPermissions({
      ...permissions,
      scan_rate_rtgs: option === 'rtgs' || option === 'both',
      scan_rate_cash: option === 'cash' || option === 'both',
    });
    setRateOptionError(null);
  };

  const rateOption = resolveRateOption();

  const handleContinue = async () => {
    if (saving) return;
    setFormError(null);
    setPhoneRefused(false);

    if (!rateOption) {
      setRateOptionError('Select a gold rate option before continuing.');
      return;
    }
    setRateOptionError(null);

    if (mode === 'edit' && editEmployeeId) {
      setSaving(true);
      try {
        // Permissions only: the details were not edited here, and a number
        // from a roster loaded before someone changed it elsewhere would read
        // to the server as a new, unproved number.
        const result = await updateEmployeeApi(editEmployeeId, { permissions });

        if (!result.success) {
          setFormError(result.error ?? 'Failed to update employee.');
          return;
        }

        updateEmployee(editEmployeeId, { permissions: { ...permissions } });
        // Back to their page, not a second copy of it on top.
        router.dismissTo(`/dashboard/employees/${editEmployeeId}` as Href);
      } finally {
        setSaving(false);
      }
      return;
    }

    // Adding: this Continue is the one create — the details from Add, the
    // MPIN from Employee Credentials and the permissions on this screen, all
    // in one call, so the employee's login carries them from the start.
    if (!isMpinPairValid(credentials.mpin, credentials.confirmMpin)) {
      // Only reachable if the draft was cleared under the flow; the MPIN is
      // set on the screen before this one.
      router.back();
      return;
    }

    // The number was proved by OTP on the way here; a proof that has lapsed
    // (the owner took more than 25 minutes) is done again from Add, where
    // Continue sends a fresh code. The MPIN and permissions stay as set.
    const phoneVerificationToken = verifiedPhoneToken(phoneVerification, draft.phone);
    const verifyAgain = () => {
      setPhoneVerification(null);
      Alert.alert(
        'Verify the phone again',
        "The employee's phone check has expired. Tap Continue to send a new OTP.",
      );
      router.dismissTo('/dashboard/employees/add' as Href);
    };
    if (!phoneVerificationToken) {
      verifyAgain();
      return;
    }

    setSaving(true);
    try {
      const result = await createEmployeeWithMpin({
        name: draft.fullName,
        phone: draft.phone,
        email: draft.email,
        // Add no longer asks for a designation; the server still requires
        // one when an employee is created, and the roster reads "Employee".
        designation: draft.designation.trim() || 'Employee',
        mpin: credentials.mpin,
        confirmMpin: credentials.confirmMpin,
        permissions,
        phoneVerificationToken,
        confirmTransfer: !!transferForPhone(phoneTransfer, draft.phone),
      });

      if (!result.success) {
        if (result.code === EMPLOYEE_ERROR_CODES.phoneNotVerified) {
          verifyAgain();
          return;
        }
        if (result.code === EMPLOYEE_ERROR_CODES.ownNumber) {
          // Nothing was saved (and no one was moved): as below.
          setOwnPhone(normalizeIndianPhone(draft.phone));
          setPhoneRefused(true);
          setFormError(OWN_NUMBER_MESSAGE);
          return;
        }
        if (result.code === EMPLOYEE_ERROR_CODES.phoneTaken) {
          // Nothing was saved. The draft stays as typed, so Add opens with
          // the number marked and everything else still filled in.
          setTakenPhone(normalizeIndianPhone(draft.phone));
          setPhoneRefused(true);
          setFormError(PHONE_TAKEN_MESSAGE);
          return;
        }
        // TRIAL_REQUIRED_FOR_MORE_EMPLOYEES and anything else: the server's
        // own words, as before.
        setFormError(result.error);
        return;
      }

      const listResult = await fetchEmployees();
      if (listResult.success && listResult.data) {
        setEmployees(listResult.data);
      }

      // The MPIN goes with the draft: nothing of it outlives the create.
      resetDraft();
      // Employee Management says so once it is back on screen.
      useEmployeeNoticeStore.getState().markCreated();
      router.dismissTo('/dashboard/employees' as Href);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <EmployeeScreenHeader title="Set Permissions" multiline={false} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <PermissionGroup
          title="DASHBOARD MATRICES — PRICE VISIBILITY ON HOME SCREEN"
          open={openGroup === 'matrices'}
          onToggle={() => toggleGroup('matrices')}
        >
          <View style={styles.goldHeader}>
            <View style={styles.goldDot} />
            <Text style={styles.goldHeaderText}>GOLD BREAKDOWNS</Text>
          </View>

          {GOLD_MATRIX_SECTIONS.map((section) => (
            <View key={section.sectionLabel} style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionHeaderText}>{section.sectionLabel}</Text>
              </View>
              {section.rows.map((row, index) => (
                <MatrixCheckboxRow
                  key={row.key}
                  label={row.label}
                  checked={permissions[row.key]}
                  onToggle={() => toggle(row.key)}
                  showDivider={index < section.rows.length - 1}
                />
              ))}
            </View>
          ))}
        </PermissionGroup>

        <PermissionGroup
          title="GIVE RATE EDIT ACCESS — ALLOW EMPLOYEE TO EDIT MARKET RATES"
          open={openGroup === 'rates'}
          onToggle={() => toggleGroup('rates')}
        >
          <MatrixCheckboxRow
            label="Gold Rate"
            checked={permissions.edit_rate_gold}
            onToggle={() => toggle('edit_rate_gold')}
            showDivider
          />
          <MatrixCheckboxRow
            label="Diamond Rate"
            checked={permissions.edit_rate_diamond}
            onToggle={() => toggle('edit_rate_diamond')}
            showDivider
          />
          <MatrixCheckboxRow
            label="Colorstone Rate"
            checked={permissions.edit_rate_colorstone}
            onToggle={() => toggle('edit_rate_colorstone')}
            showDivider
          />
          <MatrixCheckboxRow
            label="Labour Charges"
            checked={permissions.edit_rate_labour}
            onToggle={() => toggle('edit_rate_labour')}
            showDivider={false}
          />
        </PermissionGroup>

        <PermissionGroup
          title="EDIT PURITY PERCENTAGE DURING CALCULATION"
          open={openGroup === 'purity'}
          onToggle={() => toggleGroup('purity')}
        >
          <MatrixCheckboxRow
            label="Edit Purity (%)"
            checked={permissions.scan_edit_purity_percent}
            onToggle={() => toggle('scan_edit_purity_percent')}
            showDivider={false}
          />
        </PermissionGroup>

        <PermissionGroup
          title="GOLD RATE OPTIONS WHILE CALCULATING"
          open={openGroup === 'rateOptions'}
          onToggle={() => toggleGroup('rateOptions')}
        >
          <View style={styles.radioGroup}>
            {[
              { value: 'rtgs', label: 'RTGS Rate Only' },
              { value: 'cash', label: 'Retail Rate Only' },
              { value: 'both', label: 'Both RTGS & Retail Rate' },
            ].map((option, index) => {
              const selected = rateOption === option.value;
              return (
                <TouchableOpacity
                  key={option.value}
                  activeOpacity={0.8}
                  onPress={() => applyRateOption(option.value as 'rtgs' | 'cash' | 'both')}
                  style={styles.radioRow}
                >
                  <Text style={styles.radioLabel}>{option.label}</Text>
                  <View
                    style={[
                      styles.radioOuter,
                      selected && styles.radioOuterSelected,
                    ]}
                  >
                    {selected ? <View style={styles.radioInner} /> : null}
                  </View>
                  {index < 2 ? <View style={styles.radioDivider} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
          {rateOptionError ? <Text style={styles.errorText}>{rateOptionError}</Text> : null}
        </PermissionGroup>

        <PermissionGroup
          title="HISTORY — WHAT THE EMPLOYEE CAN SEE IN THEIR APP"
          open={openGroup === 'history'}
          onToggle={() => toggleGroup('history')}
        >
          <MatrixCheckboxRow
            label="A. Tag History"
            checked={permissions.history_tag}
            onToggle={() => toggle('history_tag')}
          />
          <MatrixCheckboxRow
            label="B. Cart History"
            checked={permissions.history_cart}
            onToggle={() => toggle('history_cart')}
          />
          <MatrixCheckboxRow
            label="C. Wishlist History"
            checked={permissions.history_wishlist}
            onToggle={() => toggle('history_wishlist')}
          />
          <MatrixCheckboxRow
            label="D. Estimated Invoice History"
            checked={permissions.history_estimate}
            onToggle={() => toggle('history_estimate')}
            showDivider={false}
          />

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionHeaderText}>WHOSE HISTORY CAN THEY SEE?</Text>
          </View>
          <View style={styles.radioGroup}>
            {[
              { value: false, label: 'Own history only' },
              { value: true, label: "All employees' history" },
            ].map((option, index) => {
              const selected = permissions.history_all_employees === option.value;
              return (
                <TouchableOpacity
                  key={String(option.value)}
                  activeOpacity={0.8}
                  onPress={() => setPermission('history_all_employees', option.value)}
                  style={styles.radioRow}
                >
                  <Text style={styles.radioLabel}>{option.label}</Text>
                  <View style={[styles.radioOuter, selected && styles.radioOuterSelected]}>
                    {selected ? <View style={styles.radioInner} /> : null}
                  </View>
                  {index === 0 ? <View style={styles.radioDivider} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </PermissionGroup>

        <TouchableOpacity
          activeOpacity={0.9}
          onPress={handleContinue}
          disabled={saving}
          style={saving ? styles.continueBtnDisabled : null}
        >
          <GradientView colors={Gradients.brand} borderRadius={999} style={styles.continueBtn}>
            {saving ? (
              <ActivityIndicator color={Colors.white} />
            ) : (
              <Text style={styles.continueText}>Continue</Text>
            )}
          </GradientView>
        </TouchableOpacity>
        {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
        {phoneRefused ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.dismissTo('/dashboard/employees/add' as Href)}
            style={styles.changeNumberBtn}
            accessibilityRole="button"
          >
            <Text style={styles.changeNumberText}>Change phone number</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      <BottomNav />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    paddingHorizontal: Spacing.screenHorizontal,
    paddingBottom: 120,
  },
  group: {
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
    overflow: 'hidden',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: Colors.metalGoldBg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 13,
  },
  groupTitle: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    lineHeight: 16,
    color: ACCENT_GOLD,
  },
  groupBody: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 8,
    paddingBottom: 10,
  },
  card: {
    backgroundColor: Colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
  },
  permissionCard: {
    backgroundColor: Colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.lg,
    paddingTop: 16,
    paddingBottom: 8,
    marginTop: 14,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  cardSubtitle: {
    fontSize: 12.5,
    color: Colors.textSecondary,
    marginTop: 4,
  },
  goldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 8,
    gap: 8,
  },
  goldDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: ACCENT_GOLD,
  },
  goldHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    color: ACCENT_GOLD,
    letterSpacing: 0.6,
  },
  section: {
    marginTop: 8,
  },
  sectionHeader: {
    backgroundColor: Colors.backgroundAlt,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    marginBottom: 4,
  },
  sectionHeaderText: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.textMuted,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  continueBtn: {
    height: Spacing.buttonHeight,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
    shadowColor: Colors.brand,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 26,
    elevation: 5,
  },
  continueBtnDisabled: {
    opacity: 0.7,
  },
  continueText: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.white,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.brandDeep,
    marginTop: 12,
    textAlign: 'center',
  },
  changeNumberBtn: {
    alignSelf: 'center',
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  changeNumberText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.brandDeep,
  },
  radioGroup: {
    marginTop: 12,
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  radioLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textPrimary,
    lineHeight: 20,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.white,
  },
  radioOuterSelected: {
    borderColor: Colors.textPrimary,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.brandDeep,
  },
  radioDivider: {
    position: 'absolute',
    bottom: 0,
    left: 4,
    right: 4,
    height: 1,
    backgroundColor: Colors.border,
  },
});
