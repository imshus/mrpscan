import { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { ChevronDown } from 'lucide-react-native';

import { Colors } from '@/constants/theme';

/**
 * The anchored popup is drawn the way Labour's Weight Used list is (ReviewCardKit
 * InlineOptionList): white, radius 9, the chosen row cream with the brand's red
 * text, 12.8px type. It used the platform's blue highlight and square corners,
 * so Gold Rate and Wastage looked unlike Labour on the same card.
 */
const ANCHORED_ROW_HEIGHT = 38;
const ANCHORED_RADIUS = 9;

export type SearchableSelectOption = {
  value: string;
  label?: string;
};

interface SearchableSelectDropdownProps {
  label?: string;
  value: string;
  options: readonly SearchableSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  containerClassName?: string;
  allowClear?: boolean;
  /** Mockup `.metal-field select` trigger: h38, radius 9, white bg, 12.8px text, 14px chevron. */
  compact?: boolean;
  /**
   * Opens a small list pinned under the field instead of the bottom sheet,
   * the way a platform select behaves. Intended for short option lists such
   * as RTGS / Cash, where a search box and a full sheet are overkill.
   */
  anchored?: boolean;
  /** Rows the anchored list shows before it scrolls. */
  maxVisibleRows?: number;
  /** The chosen value centred and bold, for a box that shows one figure (the review's gold rate). */
  emphasized?: boolean;
}

type AnchorRect = { x: number; y: number; width: number; height: number };

export function SearchableSelectDropdown({
  label,
  value,
  options,
  onChange,
  placeholder = '',
  searchPlaceholder = '',
  containerClassName = 'flex-1',
  allowClear = false,
  compact = false,
  anchored = false,
  maxVisibleRows = 6,
  emphasized = false,
}: SearchableSelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const { height, width: screenWidth } = useWindowDimensions();
  const triggerRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);

  const hasValue = value.trim().length > 0;

  const selectedLabel = useMemo(() => {
    const match = options.find((option) => option.value === value);
    return match?.label ?? match?.value ?? value;
  }, [options, value]);

  const filteredOptions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return options;
    return options.filter((option) => {
      const optionLabel = option.label ?? option.value;
      return (
        option.value.toLowerCase().includes(query) ||
        optionLabel.toLowerCase().includes(query)
      );
    });
  }, [options, search]);

  const closeMenu = () => {
    setOpen(false);
    setSearch('');
  };

  const maxMenuHeight = Math.min(height * 0.62, 380);

  // The anchored list is drawn in a Modal, so it needs the trigger's position
  // on screen rather than its position inside the scroll view. The popup is
  // drawn from the very top of the screen (statusBarTranslucent below), but
  // Android's window measurements start under the status bar: taken as they
  // come, the list sat a status bar too high, over the field it belongs to.
  // A layer measured inside the popup to correct for it read the same way,
  // so the status bar is added back directly.
  const openAnchored = () => {
    triggerRef.current?.measureInWindow((x, y, triggerWidth, triggerHeight) => {
      const statusBar = Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0;
      setAnchor({ x, y: y + statusBar, width: triggerWidth, height: triggerHeight });
      setOpen(true);
    });
  };

  const anchoredGeometry = () => {
    if (!anchor) return null;
    // Rows plus the 1px border top and bottom, never taller than the screen.
    const listHeight = Math.min(
      Math.min(options.length, maxVisibleRows) * ANCHORED_ROW_HEIGHT + 2,
      height - 24,
    );
    const fieldTop = anchor.y;
    const below = fieldTop + anchor.height + 4;
    // Flip above the field when there is not enough room underneath.
    const fitsBelow = below + listHeight <= height - 12;
    const top = fitsBelow ? below : Math.max(12, fieldTop - listHeight - 4);
    const menuWidth = Math.max(anchor.width, 120);
    const left = Math.min(Math.max(8, anchor.x), Math.max(8, screenWidth - menuWidth - 8));
    return { top, left, width: menuWidth, listHeight };
  };

  const geometry = anchored ? anchoredGeometry() : null;

  return (
    <View className={containerClassName}>
      {label ? (
        <Text className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-label">
          {label}
        </Text>
      ) : null}

      <Pressable
        ref={triggerRef}
        onPress={() => {
          if (open) {
            closeMenu();
            return;
          }
          if (anchored) openAnchored();
          else setOpen(true);
        }}
        className={
          compact
            ? `h-[38px] flex-row items-center justify-between rounded-[9px] border bg-white px-[9px] ${
                open ? 'border-primary' : 'border-border'
              }`
            : `h-11 flex-row items-center justify-between rounded-input border px-3.5 ${
                open ? 'border-primary bg-white' : 'border-border bg-surface-input'
              }`
        }
      >
        {/* Balances the chevron, so centred text sits in the middle of the box. */}
        {emphasized ? <View style={{ width: compact ? 14 : 16 }} /> : null}
        <Text
          className={`flex-1 ${emphasized ? 'text-center text-[15px] font-bold' : compact ? 'text-[12.8px]' : 'text-sm'} ${
            hasValue ? 'text-text-primary' : 'text-text-placeholder'
          }`}
          numberOfLines={1}
        >
          {hasValue ? selectedLabel : placeholder}
        </Text>
        <ChevronDown
          size={compact ? 14 : 16}
          color="#857A63"
          style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
        />
      </Pressable>

      {anchored ? (
        <Modal
          visible={open}
          transparent
          statusBarTranslucent
          animationType="none"
          onRequestClose={closeMenu}
        >
          <Pressable className="flex-1" onPress={closeMenu}>
            {geometry ? (
              <View
                style={{
                  position: 'absolute',
                  top: geometry.top,
                  left: geometry.left,
                  width: geometry.width,
                  maxHeight: geometry.listHeight,
                  backgroundColor: Colors.white,
                  borderRadius: ANCHORED_RADIUS,
                  borderWidth: 1,
                  borderColor: Colors.border,
                  overflow: 'hidden',
                  elevation: 8,
                  shadowColor: '#000',
                  shadowOpacity: 0.18,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 6 },
                }}
              >
                <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
                  {options.map((option) => {
                    const isSelected = option.value === value;
                    return (
                      <Pressable
                        key={option.value}
                        onPress={() => {
                          onChange(option.value);
                          closeMenu();
                        }}
                        style={{
                          height: ANCHORED_ROW_HEIGHT,
                          justifyContent: 'center',
                          paddingHorizontal: 9,
                          backgroundColor: isSelected ? Colors.backgroundAlt : Colors.white,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12.8,
                            fontWeight: isSelected ? '600' : '400',
                            color: isSelected ? Colors.brandDeep : Colors.textPrimary,
                          }}
                          numberOfLines={1}
                        >
                          {option.label ?? option.value}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
          </Pressable>
        </Modal>
      ) : null}

      <Modal
        visible={open && !anchored}
        transparent
        animationType="slide"
        onRequestClose={closeMenu}
      >
        <View className="flex-1 justify-end bg-black/35">
          <Pressable className="absolute inset-0" onPress={closeMenu} />

          <View className="rounded-t-[28px] bg-white px-4 pb-4 pt-3 shadow-lg">
            <View className="mb-4 h-1 w-10 self-center rounded-full bg-border" />
            {label ? <Text className="mb-3 text-base font-bold text-text-primary">{label}</Text> : null}

            <View className="mb-3 h-11 flex-row items-center rounded-input border border-border bg-surface-input px-3.5">
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={searchPlaceholder}
                placeholderTextColor={Colors.placeholder}
                autoCorrect={false}
                autoCapitalize="none"
                className="flex-1 text-sm text-text-primary"
              />
            </View>

            <FlatList
              data={filteredOptions}
              keyExtractor={(item) => item.value}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              showsVerticalScrollIndicator
              persistentScrollbar
              style={{ maxHeight: maxMenuHeight }}
              ListHeaderComponent={
                allowClear ? (
                  <Pressable
                    onPress={() => {
                      onChange('');
                      closeMenu();
                    }}
                    className="rounded-input px-3.5 py-3"
                  >
                    <Text className="text-sm text-text-secondary">None</Text>
                  </Pressable>
                ) : null
              }
              renderItem={({ item }) => {
                const isSelected = item.value === value;
                return (
                  <Pressable
                    onPress={() => {
                      onChange(item.value);
                      closeMenu();
                    }}
                    className={`rounded-input px-3.5 py-3 ${isSelected ? 'bg-surface-muted' : ''}`}
                  >
                    <Text
                      className={`text-sm ${
                        isSelected ? 'font-semibold text-primary' : 'text-text-secondary'
                      }`}
                    >
                      {item.label ?? item.value}
                    </Text>
                  </Pressable>
                );
              }}
              ItemSeparatorComponent={() => <View className="h-2" />}
              ListEmptyComponent={
                <Text className="px-3.5 py-3 text-sm text-text-muted">No results found.</Text>
              }
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}