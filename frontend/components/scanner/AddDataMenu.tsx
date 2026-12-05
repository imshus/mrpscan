import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, ChevronDown, ChevronUp } from 'lucide-react-native';

import { Colors, Radius } from '@/constants/theme';

export type AddDataKey = 'gold' | 'diamond' | 'colorstone' | 'labour' | 'wastage';

export interface AddDataOption {
  key: AddDataKey;
  label: string;
  /** Already on the card: ticked, and tapping it adds nothing more. */
  present: boolean;
  /** May be added again while present (a second diamond, a second colour stone). */
  repeatable?: boolean;
}

interface AddDataMenuProps {
  options: AddDataOption[];
  onAdd: (key: AddDataKey) => void;
}

/**
 * "+ Add Data" on the scan review, under Other Charges (owner, 5 Dec 2026):
 * a dashed button that opens the list of what a card can carry — Gold,
 * Diamond, Color Stone, Labour, Wastage — ticking what it already has.
 * Tapping one adds its tile to the card, empty, to be filled in.
 */
export function AddDataMenu({ options, onAdd }: AddDataMenuProps) {
  const [open, setOpen] = useState(false);

  const pick = (option: AddDataOption) => {
    if (option.present && !option.repeatable) return;
    onAdd(option.key);
    setOpen(false);
  };

  return (
    <View style={[styles.wrap, open && styles.wrapOpen]}>
      <Pressable
        onPress={() => setOpen((value) => !value)}
        style={styles.button}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.buttonText}>+ Add Data</Text>
        {/* The dropdown sign at the right end: down while closed, up while open. */}
        <View style={styles.chevron}>
          {open ? (
            <ChevronUp size={18} color={Colors.primaryDark} strokeWidth={2.6} />
          ) : (
            <ChevronDown size={18} color={Colors.primaryDark} strokeWidth={2.6} />
          )}
        </View>
      </Pressable>
      {open ? (
        <View style={styles.list}>
          {options.map((option) => (
            <Pressable
              key={option.key}
              onPress={() => pick(option)}
              style={styles.row}
              accessibilityRole="button"
              accessibilityState={{ checked: option.present }}
            >
              <Text style={[styles.rowText, option.present && styles.rowTextPresent]}>{option.label}</Text>
              {option.present ? <Check size={16} color={Colors.textPrimary} strokeWidth={2.6} /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.primaryDark,
    borderRadius: Radius.input,
    backgroundColor: Colors.white,
    overflow: 'hidden',
  },
  wrapOpen: {},
  button: { paddingVertical: 14, paddingHorizontal: 40, alignItems: 'center', justifyContent: 'center' },
  chevron: { position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center' },
  buttonText: { fontSize: 14, fontWeight: '800', color: Colors.primaryDark },
  list: { borderTopWidth: 1, borderTopColor: Colors.border },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  rowText: { fontSize: 14, fontWeight: '800', color: Colors.textPrimary },
  rowTextPresent: { color: Colors.textSecondary },
});
