import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, X } from 'lucide-react-native';

interface EmployeeCreatedToastProps {
  onClose: () => void;
  /** How long it stays before closing itself. */
  duration?: number;
}

/**
 * "Your employee has been created successfully" over Employee Management,
 * after Set Permissions creates one (owner's screenshot, 5 Dec 2026): the
 * app's ink-dark toast with a green tick, and a close button. It closes
 * itself after a few seconds too; the list stays usable behind it.
 */
export function EmployeeCreatedToast({ onClose, duration = 3500 }: EmployeeCreatedToastProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => close.current());
    }, duration);
    return () => clearTimeout(timer);
  }, [duration, opacity]);

  return (
    <View pointerEvents="box-none" style={styles.layer}>
      <Animated.View style={[styles.card, { opacity }]} accessibilityLiveRegion="polite">
        <View style={styles.iconWrap}>
          <Check size={15} color="#FFFFFF" strokeWidth={3} />
        </View>
        <Text style={styles.title}>Your employee has been created successfully</Text>
        <Pressable
          onPress={() => close.current()}
          hitSlop={10}
          style={styles.closeBtn}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <X size={14} color="#FFFDF9" strokeWidth={2.6} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

// The same ink-dark toast as the profile-updated one (ProfileUpdatedPopup),
// laid over the list instead of a dimmed backdrop, with a close button.
const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#15120D',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    shadowColor: '#15120D',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  iconWrap: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1A8A4A',
  },
  title: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#FFFDF9',
    lineHeight: 18,
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 253, 249, 0.16)',
  },
});
