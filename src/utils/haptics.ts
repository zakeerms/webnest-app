import HapticFeedback, {HapticFeedbackTypes} from 'react-native-haptic-feedback';

const OPTIONS = {
  enableVibrateFallback: true,
  ignoreAndroidSystemSettings: false,
};

const fire = (type: HapticFeedbackTypes | keyof typeof HapticFeedbackTypes) => {
  try {
    HapticFeedback.trigger(type, OPTIONS);
  } catch {
    // Haptics are a nicety; never let them break an action.
  }
};

/** One shared vocabulary of haptics, so the same kind of action always feels the same. */
export const haptics = {
  /** Tapping a tile, a dock button, a chip. */
  tap: () => fire('impactLight'),
  /** Long-press that changes mode (edit mode, drag start). */
  press: () => fire('impactMedium'),
  /** Swiping between pages, toggling a switch, picking a tab. */
  select: () => fire('selection'),
  /** Something was saved or added. */
  success: () => fire('notificationSuccess'),
  /** A destructive or blocked action. */
  warning: () => fire('notificationWarning'),
  /** Drop after a drag. */
  soft: () => fire('soft'),
};
