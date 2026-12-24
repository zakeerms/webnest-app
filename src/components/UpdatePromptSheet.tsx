import React from 'react';
import {Image, Modal, Platform, Pressable, StyleSheet, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {openStoreListing, StoreRelease} from '../services/updateCheck';
import {useAppTheme} from '../theme/useAppTheme';
import {haptics} from '../utils/haptics';

const LOGO_IMAGE = require('../assets/images/webnest-logo.png');

interface UpdatePromptSheetProps {
  release: StoreRelease | null;
  onDismiss: () => void;
}

/** "A new version is ready" card shown when the store has a newer WebNest. */
export const UpdatePromptSheet = ({release, onDismiss}: UpdatePromptSheetProps) => {
  const {palette} = useAppTheme();
  const insets = useSafeAreaInsets();
  const storeName = Platform.OS === 'ios' ? 'the App Store' : 'Google Play';

  return (
    <Modal
      visible={release !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} accessibilityLabel="Not now" />
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.card,
              shadowColor: palette.shadow,
              marginBottom: Math.max(insets.bottom, 16),
            },
          ]}>
          <Image source={LOGO_IMAGE} style={styles.logo} accessibilityIgnoresInvertColors />
          <Text style={[styles.title, {color: palette.textPrimary}]}>A new WebNest is ready</Text>
          <Text style={[styles.body, {color: palette.textSecondary}]}>
            Version {release?.version} is on {storeName}. Update to get the latest features and
            fixes.
          </Text>
          {release?.releaseNotes ? (
            <View style={[styles.notes, {backgroundColor: palette.backgroundAlt}]}>
              <Text style={[styles.notesLabel, {color: palette.textSecondary}]}>What's new</Text>
              <Text style={[styles.notesText, {color: palette.textPrimary}]} numberOfLines={5}>
                {release.releaseNotes}
              </Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.success();
              if (release) {
                openStoreListing(release);
              }
              onDismiss();
            }}
            style={({pressed}) => [
              styles.primary,
              {backgroundColor: palette.accent},
              pressed ? styles.pressed : null,
            ]}>
            <Text style={[styles.primaryText, {color: palette.accentInk}]}>Update now</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptics.tap();
              onDismiss();
            }}
            style={({pressed}) => [styles.secondary, pressed ? styles.pressed : null]}>
            <Text style={[styles.secondaryText, {color: palette.textSecondary}]}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
    backgroundColor: 'rgba(10, 8, 20, 0.45)',
  },
  card: {
    borderRadius: 30,
    padding: 22,
    alignItems: 'center',
    gap: 10,
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: {width: 0, height: 12},
    elevation: 12,
  },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 16,
    marginBottom: 4,
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    textAlign: 'center',
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  notes: {
    alignSelf: 'stretch',
    borderRadius: 18,
    padding: 14,
    gap: 4,
  },
  notesLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  notesText: {
    fontSize: 14,
    lineHeight: 20,
  },
  primary: {
    alignSelf: 'stretch',
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  primaryText: {
    fontSize: 16,
    fontWeight: '800',
  },
  secondary: {
    alignSelf: 'stretch',
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
});
