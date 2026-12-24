import React, {useEffect, useState} from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {useAppTheme} from '../theme/useAppTheme';
import {haptics} from '../utils/haptics';

interface CategoryNameSheetProps {
  visible: boolean;
  title: string;
  initialName?: string;
  confirmLabel?: string;
  /** Shown as a red button at the bottom, e.g. "Delete category". */
  destructiveLabel?: string;
  onDestructive?: () => void;
  onSubmit: (name: string) => void;
  onClose: () => void;
}

/** A small centered card that asks for a category name. Works the same on iOS and Android. */
export const CategoryNameSheet = ({
  visible,
  title,
  initialName = '',
  confirmLabel = 'Save',
  destructiveLabel,
  onDestructive,
  onSubmit,
  onClose,
}: CategoryNameSheetProps) => {
  const {palette} = useAppTheme();
  const [name, setName] = useState(initialName);

  useEffect(() => {
    if (visible) {
      setName(initialName);
    }
  }, [initialName, visible]);

  const canSubmit = name.trim().length > 0;
  const submit = () => {
    if (!canSubmit) {
      return;
    }
    haptics.success();
    onSubmit(name.trim());
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.card, {backgroundColor: palette.card, shadowColor: palette.shadow}]}>
          <Text style={[styles.title, {color: palette.textPrimary}]}>{title}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. Work, Shopping, News"
            placeholderTextColor={palette.textSecondary}
            autoFocus
            maxLength={24}
            returnKeyType="done"
            onSubmitEditing={submit}
            accessibilityLabel="Category name"
            style={[
              styles.input,
              {color: palette.textPrimary, backgroundColor: palette.input, borderColor: palette.border},
            ]}
          />
          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({pressed}) => [
                styles.button,
                {backgroundColor: palette.backgroundAlt},
                pressed ? styles.pressed : null,
              ]}>
              <Text style={[styles.buttonText, {color: palette.textPrimary}]}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{disabled: !canSubmit}}
              disabled={!canSubmit}
              onPress={submit}
              style={({pressed}) => [
                styles.button,
                {backgroundColor: palette.accent, opacity: canSubmit ? 1 : 0.5},
                pressed ? styles.pressed : null,
              ]}>
              <Text style={[styles.buttonText, {color: palette.accentInk}]}>{confirmLabel}</Text>
            </Pressable>
          </View>
          {destructiveLabel && onDestructive ? (
            <Pressable
              accessibilityRole="button"
              onPress={onDestructive}
              style={({pressed}) => [styles.destructive, pressed ? styles.pressed : null]}>
              <Text style={[styles.buttonText, {color: palette.danger}]}>{destructiveLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    backgroundColor: 'rgba(10, 8, 20, 0.45)',
  },
  card: {
    borderRadius: 26,
    padding: 20,
    gap: 14,
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: {width: 0, height: 12},
    elevation: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
  },
  input: {
    height: 50,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
  },
  button: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  destructive: {
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
});
