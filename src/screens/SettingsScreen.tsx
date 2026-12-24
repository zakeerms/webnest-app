import React, {type ComponentProps, useLayoutEffect, useState} from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import CookieManager from '@react-native-cookies/cookies';
import {errorCodes, isErrorWithCode} from '@react-native-documents/picker';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {GlowBackground} from '../components/GlowBackground';
import {parseExportPayload, serializeExportPayload} from '../services/exportPayload';
import {importPayloadFromJsonFile, exportPayloadToJsonFile} from '../services/importExportService';
import {useWebNestStore} from '../store/useWebNestStore';
import {deleteWebSessions} from '../services/webSessions';
import {useAppTheme} from '../theme/useAppTheme';
import {RootStackParamList} from '../navigation/types';
import {ExportPayload, ThemeMode} from '../types/models';
import {sendFeedback} from '../services/feedback';
import {haptics} from '../utils/haptics';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;

export const SettingsScreen = ({navigation}: Props) => {
  const {palette, isDark} = useAppTheme();
  const insets = useSafeAreaInsets();

  const apps = useWebNestStore(state => state.apps);
  const settings = useWebNestStore(state => state.settings);
  const setThemeMode = useWebNestStore(state => state.setThemeMode);
  const importPayload = useWebNestStore(state => state.importPayload);
  const bumpCacheResetKey = useWebNestStore(state => state.bumpCacheResetKey);

  const [busyAction, setBusyAction] = useState<string | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({headerShown: false});
  }, [navigation]);

  const clearCache = async () => {
    try {
      setBusyAction('cache');
      await CookieManager.clearAll(true);
      if (Platform.OS === 'android') {
        await CookieManager.flush();
      }
      await deleteWebSessions(useWebNestStore.getState().apps.map(app => app.separateSessionId));
      bumpCacheResetKey();
      haptics.success();
      Alert.alert('Cache cleared', 'WebView cookies and session state have been reset.');
    } catch {
      Alert.alert('Clear cache failed', 'Try again after restarting the app.');
    } finally {
      setBusyAction(null);
    }
  };

  const buildPayload = (): ExportPayload => ({
    version: 1,
    exportedAt: new Date().toISOString(),
    apps,
    settings,
    categories: useWebNestStore.getState().categories,
    pillOrder: useWebNestStore.getState().pillOrder,
  });

  const handleExport = async () => {
    try {
      setBusyAction('export');
      await exportPayloadToJsonFile(buildPayload());
      haptics.success();
    } catch {
      haptics.warning();
      Alert.alert('Export failed', 'Could not create the backup file. Try "Copy backup text" instead.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyBackup = () => {
    Clipboard.setString(serializeExportPayload(buildPayload()));
    haptics.success();
    Alert.alert(
      'Backup copied',
      `${apps.length} ${apps.length === 1 ? 'site' : 'sites'} copied as text. Paste it into a note or message to keep it safe.`,
    );
  };

  const handlePasteBackup = async () => {
    const text = await Clipboard.getString();
    if (!text.trim()) {
      haptics.warning();
      Alert.alert('Nothing to paste', 'Copy your WebNest backup text first, then tap Paste again.');
      return;
    }

    let imported: ExportPayload;
    try {
      imported = parseExportPayload(text);
    } catch {
      haptics.warning();
      Alert.alert('Not a WebNest backup', 'The copied text is not a WebNest backup.');
      return;
    }

    Alert.alert(
      'Replace your sites?',
      `This imports ${imported.apps.length} ${imported.apps.length === 1 ? 'site' : 'sites'} and replaces the ${apps.length} in your Nest now.`,
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Import',
          onPress: () => {
            importPayload(imported);
            haptics.success();
            navigation.goBack();
          },
        },
      ],
    );
  };

  const handleImport = async () => {
    try {
      setBusyAction('import');
      const imported = await importPayloadFromJsonFile();
      importPayload(imported);
      haptics.success();
      Alert.alert('Import complete', `Imported ${imported.apps.length} apps.`);
      navigation.goBack();
    } catch (error) {
      if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
        return;
      }

      Alert.alert('Import failed', 'This file is not a valid WebNest export (version 1).');
    } finally {
      setBusyAction(null);
    }
  };

  const themeOptions: Array<{mode: ThemeMode; label: string; icon: IoniconName}> = [
    {mode: 'light', label: 'Light', icon: 'sunny'},
    {mode: 'dark', label: 'Dark', icon: 'moon'},
    {mode: 'system', label: 'Auto', icon: 'phone-portrait-outline'},
  ];

  const applyTheme = (mode: ThemeMode) => {
    haptics.select();
    setThemeMode(mode);
  };

  const rows: Array<{key: string; label: string; hint: string; icon: IoniconName; onPress: () => void}> = [
    {
      key: 'cache',
      label: 'Clear website data',
      hint: 'Signs you out of sites and resets cookies',
      icon: 'trash-bin-outline',
      onPress: clearCache,
    },
    {
      key: 'export',
      label: 'Export my sites',
      hint: 'Save a backup file you can share',
      icon: 'share-outline',
      onPress: handleExport,
    },
    {
      key: 'copy',
      label: 'Copy backup text',
      hint: 'Copy your sites as text to paste anywhere',
      icon: 'copy-outline',
      onPress: handleCopyBackup,
    },
    {
      key: 'import',
      label: 'Import sites',
      hint: 'Restore from a WebNest backup file',
      icon: 'download-outline',
      onPress: handleImport,
    },
    {
      key: 'paste',
      label: 'Paste backup text',
      hint: 'Restore from backup text you copied',
      icon: 'clipboard-outline',
      onPress: handlePasteBackup,
    },
  ];

  return (
    <View style={[styles.container, {backgroundColor: palette.background}]}>
      <GlowBackground />
      <View style={[styles.header, {paddingTop: insets.top + 10}]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({pressed}) => [
            styles.backButton,
            {backgroundColor: palette.glass, borderColor: palette.glassBorder},
            pressed ? styles.pressed : null,
          ]}
          onPress={() => {
            haptics.tap();
            navigation.goBack();
          }}>
          <Ionicons name="chevron-back" size={22} color={palette.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, {color: palette.textPrimary}]}>Settings</Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, {paddingBottom: Math.max(insets.bottom + 26, 30)}]}>
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionTitle, {color: palette.textSecondary}]}>Appearance</Text>
          <View
            accessibilityRole="radiogroup"
            style={[styles.segment, {backgroundColor: palette.glass, borderColor: palette.glassBorder}]}>
            {themeOptions.map(option => {
              const selected = settings.themeMode === option.mode;
              return (
                <Pressable
                  key={option.mode}
                  accessibilityRole="radio"
                  accessibilityState={{checked: selected}}
                  onPress={() => applyTheme(option.mode)}
                  style={[
                    styles.segmentButton,
                    selected ? {backgroundColor: palette.accent, shadowColor: palette.accent} : null,
                    selected ? styles.segmentButtonSelected : null,
                  ]}>
                  <Ionicons
                    name={option.icon}
                    size={18}
                    color={selected ? palette.accentInk : palette.textSecondary}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      {color: selected ? palette.accentInk : palette.textSecondary},
                    ]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {settings.themeMode === 'system' ? (
            <Text style={[styles.hint, {color: palette.textSecondary}]}>
              Following your phone — currently {isDark ? 'dark' : 'light'}.
            </Text>
          ) : null}
        </View>

        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionTitle, {color: palette.textSecondary}]}>Your data</Text>
          <View style={[styles.card, {backgroundColor: palette.glass, borderColor: palette.glassBorder}]}>
            {rows.map((row, index) => (
              <Pressable
                key={row.key}
                accessibilityRole="button"
                disabled={Boolean(busyAction)}
                onPress={() => {
                  haptics.tap();
                  row.onPress();
                }}
                style={({pressed}) => [
                  styles.row,
                  index < rows.length - 1 ? [styles.rowDivider, {borderBottomColor: palette.border}] : null,
                  pressed ? styles.rowPressed : null,
                  busyAction && busyAction !== row.key ? styles.rowDisabled : null,
                ]}>
                <View style={[styles.rowIcon, {backgroundColor: palette.accentSoft}]}>
                  <Ionicons name={row.icon} size={18} color={palette.accent} />
                </View>
                <View style={styles.rowTextWrap}>
                  <Text style={[styles.rowLabel, {color: palette.textPrimary}]}>
                    {busyAction === row.key ? 'Working…' : row.label}
                  </Text>
                  <Text style={[styles.rowHint, {color: palette.textSecondary}]}>{row.hint}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={palette.textSecondary} />
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionTitle, {color: palette.textSecondary}]}>Help</Text>
          <View style={[styles.card, {backgroundColor: palette.glass, borderColor: palette.glassBorder}]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send feedback"
              onPress={() => {
                haptics.tap();
                sendFeedback();
              }}
              style={({pressed}) => [styles.row, pressed ? styles.rowPressed : null]}>
              <View style={[styles.rowIcon, {backgroundColor: palette.accentSoft}]}>
                <Ionicons name="chatbubble-ellipses-outline" size={18} color={palette.accent} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={[styles.rowLabel, {color: palette.textPrimary}]}>Send feedback</Text>
                <Text style={[styles.rowHint, {color: palette.textSecondary}]}>
                  Ideas, bugs or love notes — email the WebNest team
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={palette.textSecondary} />
            </Pressable>
          </View>
        </View>

        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionTitle, {color: palette.textSecondary}]}>About</Text>
          <View style={[styles.card, styles.aboutCard, {backgroundColor: palette.glass, borderColor: palette.glassBorder}]}>
            <Text style={[styles.aboutTitle, {color: palette.textPrimary}]}>WebNest</Text>
            <Text style={[styles.aboutText, {color: palette.textSecondary}]}>
              Your favourite websites as full-screen apps, on iPhone and Android. {apps.filter(app => !app.trash).length} sites in your Nest.
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 8,
    gap: 14,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  pressed: {
    opacity: 0.8,
    transform: [{scale: 0.96}],
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 24,
  },
  sectionWrap: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  segment: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 26,
    padding: 4,
    gap: 4,
  },
  segmentButton: {
    flex: 1,
    height: 46,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segmentButtonSelected: {
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 6},
    elevation: 4,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
  },
  hint: {
    fontSize: 13,
    fontWeight: '500',
    paddingHorizontal: 4,
  },
  card: {
    borderWidth: 1,
    borderRadius: 24,
    overflow: 'hidden',
  },
  row: {
    minHeight: 68,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowDivider: {
    borderBottomWidth: 1,
  },
  rowPressed: {
    opacity: 0.7,
  },
  rowDisabled: {
    opacity: 0.45,
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextWrap: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  rowHint: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  aboutCard: {
    padding: 18,
    gap: 6,
  },
  aboutTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
  },
  aboutText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
});
