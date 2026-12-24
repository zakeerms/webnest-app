import React, {useState} from 'react';
import {Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {saveAppIconToPhotos, supportsAppWidget} from '../services/homeShortcuts';
import {useAppTheme} from '../theme/useAppTheme';
import {WebAppItem} from '../types/models';
import {haptics} from '../utils/haptics';
import {SiteIcon} from './SiteIcon';

interface Props {
  app: WebAppItem | null;
  onClose: () => void;
}

type Path = 'widget' | 'shortcut';

/**
 * iPhone only. iOS doesn't let apps put icons on the Home Screen, so this walks the person
 * through the two ways that do work: the WebNest widget (iOS 17+) or a Shortcuts icon.
 */
export const HomeScreenGuideSheet = ({app, onClose}: Props) => {
  const {palette} = useAppTheme();
  const insets = useSafeAreaInsets();
  const widgetAvailable = supportsAppWidget();
  const [path, setPath] = useState<Path>(widgetAvailable ? 'widget' : 'shortcut');
  const [iconSaved, setIconSaved] = useState<'idle' | 'saved' | 'failed'>('idle');

  if (!app) {
    return null;
  }

  const saveIcon = async () => {
    haptics.tap();
    try {
      const saved = await saveAppIconToPhotos(app.id);
      setIconSaved(saved ? 'saved' : 'failed');
      if (saved) {
        haptics.success();
      }
    } catch {
      setIconSaved('failed');
    }
  };

  const widgetSteps = [
    'Go to your Home Screen, then touch and hold an empty spot until the icons jiggle.',
    'Tap Edit in the top corner, then Add Widget, and search for WebNest.',
    `Add the "WebNest App" widget, tap Done, then touch and hold the widget, tap Edit Widget and choose ${app.name}.`,
  ];

  const shortcutSteps = [
    'Open the Shortcuts app and tap + to make a new shortcut.',
    `Search for WebNest, choose "Open App in WebNest" and pick ${app.name}.`,
    'Tap the share button at the bottom, then Add to Home Screen.',
    `Name it ${app.name}, tap the small icon and choose Select Photo to use the icon you saved, then tap Add.`,
  ];

  const steps = path === 'widget' ? widgetSteps : shortcutSteps;

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.container, {backgroundColor: palette.card}]}>
        <View style={styles.header}>
          <View style={[styles.grabber, {backgroundColor: palette.border}]} />
          <View style={styles.headerRow}>
            <Text style={[styles.title, {color: palette.textPrimary}]}>Add to Home Screen</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={8}
              style={[styles.closeButton, {backgroundColor: palette.backgroundAlt}]}
              onPress={() => {
                haptics.tap();
                onClose();
              }}>
              <Ionicons name="close" size={20} color={palette.textPrimary} />
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, {paddingBottom: Math.max(insets.bottom + 24, 30)}]}>
          <View style={[styles.appRow, {backgroundColor: palette.accentSoft}]}>
            <SiteIcon uri={app.faviconUrl} label={app.name} size={52} radius={16} />
            <Text style={[styles.intro, {color: palette.textPrimary}]}>
              iPhone doesn't let apps add icons to the Home Screen themselves, but you can do it in a
              few taps. One tap then opens {app.name} in WebNest.
            </Text>
          </View>

          {widgetAvailable ? (
            <View style={[styles.segment, {backgroundColor: palette.backgroundAlt}]}>
              {(['widget', 'shortcut'] as Path[]).map(option => {
                const selected = option === path;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{selected}}
                    style={[styles.segmentItem, selected ? {backgroundColor: palette.card} : null]}
                    onPress={() => {
                      haptics.select();
                      setPath(option);
                    }}>
                    <Text
                      style={[
                        styles.segmentText,
                        {color: selected ? palette.textPrimary : palette.textSecondary},
                      ]}>
                      {option === 'widget' ? 'Widget (recommended)' : 'Shortcut icon'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <Text style={[styles.pathNote, {color: palette.textSecondary}]}>
            {path === 'widget'
              ? `Shows ${app.name}'s icon and name as a small widget. Opens straight into WebNest.`
              : 'An icon-sized shortcut. Takes a few more steps in the Shortcuts app.'}
          </Text>

          {steps.map((step, index) => (
            <View key={step} style={styles.step}>
              <View style={[styles.stepNumber, {backgroundColor: palette.accent}]}>
                <Text style={[styles.stepNumberText, {color: palette.accentInk}]}>{index + 1}</Text>
              </View>
              <Text style={[styles.stepText, {color: palette.textPrimary}]}>{step}</Text>
            </View>
          ))}

          {path === 'shortcut' ? (
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                style={({pressed}) => [
                  styles.secondaryButton,
                  {backgroundColor: palette.backgroundAlt},
                  pressed ? styles.pressed : null,
                ]}
                onPress={saveIcon}>
                <Ionicons
                  name={iconSaved === 'saved' ? 'checkmark-circle' : 'download-outline'}
                  size={18}
                  color={palette.textPrimary}
                />
                <Text style={[styles.secondaryButtonText, {color: palette.textPrimary}]}>
                  {iconSaved === 'saved' ? 'Icon saved to Photos' : 'Save icon to Photos'}
                </Text>
              </Pressable>
              {iconSaved === 'failed' ? (
                <Text style={[styles.error, {color: palette.danger}]}>
                  Couldn't save the icon. Check that WebNest may add photos in Settings.
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                style={({pressed}) => [
                  styles.primaryButton,
                  {backgroundColor: palette.accent},
                  pressed ? styles.pressed : null,
                ]}
                onPress={() => {
                  haptics.tap();
                  Linking.openURL('shortcuts://').catch(() => undefined);
                }}>
                <Text style={[styles.primaryButtonText, {color: palette.accentInk}]}>
                  Open Shortcuts
                </Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              style={({pressed}) => [
                styles.primaryButton,
                {backgroundColor: palette.accent},
                pressed ? styles.pressed : null,
              ]}
              onPress={() => {
                haptics.tap();
                onClose();
              }}>
              <Text style={[styles.primaryButtonText, {color: palette.accentInk}]}>Got it</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
    gap: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 16,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 20,
  },
  intro: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 11,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
  },
  pathNote: {
    fontSize: 14,
    lineHeight: 20,
  },
  step: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: {
    fontSize: 14,
    fontWeight: '800',
  },
  stepText: {
    flex: 1,
    fontSize: 16,
    lineHeight: 23,
  },
  actions: {
    gap: 12,
  },
  primaryButton: {
    minHeight: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryButtonText: {
    fontSize: 17,
    fontWeight: '800',
  },
  secondaryButton: {
    minHeight: 50,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: '700',
  },
  error: {
    fontSize: 13,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
    transform: [{scale: 0.97}],
  },
});
