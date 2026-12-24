import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import {launchImageLibrary} from 'react-native-image-picker';
import RNFS from 'react-native-fs';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import Animated, {FadeInDown} from 'react-native-reanimated';
import {CategoryNameSheet} from '../components/CategoryNameSheet';
import {HomeScreenGuideSheet} from '../components/HomeScreenGuideSheet';
import {SiteIcon} from '../components/SiteIcon';
import {RootStackParamList} from '../navigation/types';
import {
  homeShortcutsAvailable,
  onShortcutPinned,
  pinAppToHomeScreen,
} from '../services/homeShortcuts';
import {fetchWebMetadata} from '../services/metadataService';
import {createSessionId, deleteWebSessions, isWebSessionSupported} from '../services/webSessions';
import {useWebNestStore} from '../store/useWebNestStore';
import {useAppTheme} from '../theme/useAppTheme';
import {haptics} from '../utils/haptics';
import {normalizeImageUri} from '../utils/imageUri';
import {deriveNameFromUrl} from '../utils/nameDeriver';
import {buildRootFaviconUrl, getHostnameFromUrl} from '../utils/urlNormalizer';
import {
  AddEditValidationErrors,
  normalizeValidatedUrl,
  validateAddEditInputs,
} from '../utils/validators';

type Props = NativeStackScreenProps<RootStackParamList, 'AddEdit'>;
const METADATA_DEBOUNCE_MS = 320;

const getPreviewTitle = (manualName: string, url: string): string => {
  const trimmed = manualName.trim();
  if (trimmed) {
    return trimmed;
  }

  const derived = deriveNameFromUrl(url);
  return derived === 'Web App' ? 'App Preview' : derived;
};

const getAutoNameFromUrl = (value: string): string => {
  const derived = deriveNameFromUrl(value);
  return derived === 'Web App' ? '' : derived;
};

const buildAutoFavicon = (value: string): string | null => {
  const favicon = buildRootFaviconUrl(value);
  return normalizeImageUri(favicon);
};

export const AddEditScreen = ({navigation, route}: Props) => {
  const {palette, isDark} = useAppTheme();
  const insets = useSafeAreaInsets();
  const apps = useWebNestStore(state => state.apps);
  const addApp = useWebNestStore(state => state.addApp);
  const updateApp = useWebNestStore(state => state.updateApp);
  const hasDuplicateUrl = useWebNestStore(state => state.hasDuplicateUrl);
  const categories = useWebNestStore(state => state.categories);
  const addCategory = useWebNestStore(state => state.addCategory);

  const existing = useMemo(
    () => apps.find(item => item.id === route.params?.appId),
    [apps, route.params?.appId],
  );

  const autoFaviconForExisting = useMemo(
    () => buildAutoFavicon(existing?.url ?? ''),
    [existing?.url],
  );
  const existingIconNormalized = useMemo(
    () => normalizeImageUri(existing?.faviconUrl),
    [existing?.faviconUrl],
  );
  const existingHasCustomIcon =
    Boolean(existingIconNormalized) &&
    existingIconNormalized !== autoFaviconForExisting;

  const [url, setUrl] = useState(existing?.url ?? '');
  const [name, setName] = useState(existing?.name ?? '');
  // A new site starts in the category the home screen is showing, if that is a category.
  const [categoryIds, setCategoryIds] = useState<string[]>(() => {
    if (existing) {
      return existing.categoryIds ?? [];
    }
    const {homeFilter, categories: known} = useWebNestStore.getState();
    return known.some(item => item.id === homeFilter) ? [homeFilter] : [];
  });
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [savePageLocationEnabled, setSavePageLocationEnabled] = useState(
    existing?.savePageLocationEnabled ?? false,
  );
  const [immersiveEnabled, setImmersiveEnabled] = useState(existing?.immersiveEnabled ?? false);
  const [separateSessionEnabled, setSeparateSessionEnabled] = useState(
    Boolean(existing?.separateSessionId),
  );
  const [sessionsSupported, setSessionsSupported] = useState(false);

  useEffect(() => {
    let cancelled = false;
    isWebSessionSupported().then(supported => {
      if (!cancelled) {
        setSessionsSupported(supported);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [faviconPreview, setFaviconPreview] = useState<string | null>(
    existingIconNormalized ?? buildAutoFavicon(existing?.url ?? ''),
  );
  const [useCustomIcon, setUseCustomIcon] = useState(existingHasCustomIcon);
  const [nameTouched, setNameTouched] = useState(Boolean(existing?.name));
  const [errors, setErrors] = useState<AddEditValidationErrors>({});
  const [focusedField, setFocusedField] = useState<'url' | 'name' | null>(null);
  const metadataRequestIdRef = useRef(0);
  const [showHomeGuide, setShowHomeGuide] = useState(false);

  // Android: the launcher tells us once the person confirms its "Add to Home screen" prompt.
  useEffect(() => {
    if (!existing) {
      return;
    }
    const subscription = onShortcutPinned(appId => {
      if (appId === existing.id) {
        haptics.success();
        Alert.alert('Added to your Home Screen', `Tap ${existing.name} there to open it in WebNest.`);
      }
    });
    return () => subscription.remove();
  }, [existing]);

  const addToHomeScreen = async () => {
    if (!existing) {
      return;
    }
    haptics.tap();
    if (Platform.OS === 'ios') {
      setShowHomeGuide(true);
      return;
    }
    try {
      const result = await pinAppToHomeScreen(existing.id);
      if (result === 'unsupported') {
        haptics.warning();
        Alert.alert(
          "Your launcher can't add shortcuts",
          `Your phone's home screen app doesn't support shortcuts from other apps. Long-press the WebNest icon to find your most-used apps instead.`,
        );
      }
    } catch {
      haptics.warning();
      Alert.alert('Could not add the shortcut', 'Please try again in a moment.');
    }
  };

  const previewTitle = useMemo(() => getPreviewTitle(name, url), [name, url]);
  const previewImageUri = useMemo(
    () => normalizeImageUri(faviconPreview),
    [faviconPreview],
  );
  const showPreviewCard = Boolean(url.trim()) || Boolean(previewImageUri) || Boolean(existing);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: false,
    });
  }, [navigation]);

  useEffect(() => {
    if (useCustomIcon) {
      return;
    }

    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setFaviconPreview(null);
      return;
    }

    const requestId = metadataRequestIdRef.current + 1;
    metadataRequestIdRef.current = requestId;
    const debounceTimer = setTimeout(() => {
      const loadMetadata = async () => {
        try {
          const metadata = await fetchWebMetadata(trimmedUrl);
          if (metadataRequestIdRef.current !== requestId) {
            return;
          }

          const nextIcon = normalizeImageUri(metadata.faviconUrl) ?? buildAutoFavicon(trimmedUrl);
          setFaviconPreview(nextIcon);

        } catch {
          if (metadataRequestIdRef.current !== requestId) {
            return;
          }
          setFaviconPreview(buildAutoFavicon(trimmedUrl));
        }
      };

      loadMetadata();
    }, METADATA_DEBOUNCE_MS);

    return () => {
      clearTimeout(debounceTimer);
    };
  }, [url, useCustomIcon]);

  const updateUrl = (value: string) => {
    setErrors(prev => ({...prev, url: ''}));
    setUrl(value);

    if (!nameTouched) {
      setName(getAutoNameFromUrl(value));
    }

    if (!useCustomIcon) {
      setFaviconPreview(buildAutoFavicon(value));
    }
  };

  const pickCustomIcon = async () => {
    try {
      // Opens the Photos library (PHPicker on iPhone, the system photo picker on Android).
      const result = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        maxWidth: 512,
        maxHeight: 512,
        quality: 0.9,
      });

      if (result.didCancel) {
        return;
      }

      const asset = result.assets?.[0];
      if (result.errorCode || !asset?.uri) {
        Alert.alert('Icon selection failed', result.errorMessage || 'Could not import this image.');
        return;
      }

      // The picker hands back a temporary file, so keep a copy that survives cache clean-ups.
      const extension = (asset.fileName?.split('.').pop() || 'jpg').toLowerCase();
      const iconsDir = `${RNFS.DocumentDirectoryPath}/icons`;
      const destination = `${iconsDir}/icon-${Date.now()}.${extension}`;
      await RNFS.mkdir(iconsDir);
      await RNFS.copyFile(decodeURI(asset.uri.replace('file://', '')), destination);

      const normalizedUri = normalizeImageUri(`file://${destination}`);
      if (!normalizedUri) {
        Alert.alert('Invalid image', 'Please choose another image.');
        return;
      }

      haptics.success();
      setUseCustomIcon(true);
      setFaviconPreview(normalizedUri);
    } catch {
      Alert.alert('Icon selection failed', 'Could not import this image.');
    }
  };

  const copyIconPath = () => {
    if (!previewImageUri) {
      return;
    }
    Clipboard.setString(previewImageUri);
    haptics.success();
    Alert.alert(useCustomIcon ? 'Icon path copied' : 'Icon link copied', previewImageUri);
  };

  const resetAutoIcon = () => {
    setUseCustomIcon(false);
    setFaviconPreview(buildAutoFavicon(url));
  };

  const handleSave = async () => {
    const validation = validateAddEditInputs({
      url,
      name,
      offlineEnabled: false,
      offlineUrl: '',
    });

    if (Object.keys(validation).length > 0) {
      haptics.warning();
      setErrors(validation);
      return;
    }

    const normalizedUrl = normalizeValidatedUrl(url);

    // The same site may be added again when it gets its own sign-in (a second account).
    if (!separateSessionEnabled && hasDuplicateUrl(normalizedUrl, existing?.id)) {
      haptics.warning();
      Alert.alert('Already added', 'This URL is already in your launcher.');
      return;
    }

    const finalName = name.trim() || deriveNameFromUrl(normalizedUrl);
    const fallbackAutoIcon = buildAutoFavicon(normalizedUrl);
    let resolvedFaviconUrl = previewImageUri || fallbackAutoIcon;

    if (!useCustomIcon && (!previewImageUri || previewImageUri === fallbackAutoIcon)) {
      try {
        const metadata = await fetchWebMetadata(normalizedUrl);
        resolvedFaviconUrl = normalizeImageUri(metadata.faviconUrl) || resolvedFaviconUrl;
      } catch {
        // Keep the currently resolved fallback icon.
      }
    }

    const payload = {
      url: normalizedUrl,
      name: finalName,
      faviconUrl: resolvedFaviconUrl,
      // Desktop site and Offline page were retired; saving switches them off for good.
      offlineUrl: null,
      offlineEnabled: false,
      savePageLocationEnabled,
      desktopSiteEnabled: false,
      immersiveEnabled,
      categoryIds: categoryIds.filter(id => categories.some(item => item.id === id)),
      separateSessionId: separateSessionEnabled
        ? existing?.separateSessionId ?? createSessionId()
        : null,
    };

    if (existing?.separateSessionId && !separateSessionEnabled) {
      deleteWebSessions([existing.separateSessionId]);
    }

    if (existing) {
      updateApp(existing.id, payload);
    } else {
      addApp(payload);
    }

    haptics.success();
    navigation.goBack();
  };

  const placeholderColor = palette.textSecondary;
  const hostname = getHostnameFromUrl(url).replace(/^www\./, '');

  const inputStyle = (hasError: boolean, focused = false) => [
    styles.input,
    {
      color: palette.textPrimary,
      backgroundColor: palette.input,
      borderColor: hasError ? palette.danger : focused ? palette.accent : palette.border,
      borderWidth: focused || hasError ? 2 : 1,
    },
  ];

  const toggleCategory = (id: string) => {
    haptics.select();
    setCategoryIds(current =>
      current.includes(id) ? current.filter(existingId => existingId !== id) : [...current, id],
    );
  };

  const toggle = (setter: (value: boolean) => void) => (value: boolean) => {
    haptics.select();
    setter(value);
  };

  return (
    <View style={[styles.container, {backgroundColor: palette.card}]}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.select({ios: 'padding', android: undefined})}>
        <View style={[styles.header, {paddingTop: Platform.OS === 'ios' ? 10 : insets.top + 10}]}>
          <View style={[styles.grabber, {backgroundColor: palette.border}]} />
          <View style={styles.headerRow}>
            <Text style={[styles.headerTitle, {color: palette.textPrimary}]}>
              {existing ? 'Edit site' : 'Add a site'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={8}
              style={({pressed}) => [
                styles.headerIconButton,
                {backgroundColor: palette.backgroundAlt},
                pressed ? styles.pressed : null,
              ]}
              onPress={() => {
                haptics.tap();
                navigation.goBack();
              }}>
              <Ionicons name="close" size={20} color={palette.textPrimary} />
            </Pressable>
          </View>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.content, {paddingBottom: Math.max(insets.bottom + 26, 30)}]}>
          {showPreviewCard ? (
            <Animated.View
              entering={FadeInDown.springify().damping(16)}
              style={[
                styles.previewCard,
                {
                  backgroundColor: palette.accentSoft,
                  borderColor: isDark ? palette.glassBorder : '#ECE8F7',
                },
              ]}>
              <View style={[styles.previewIconWrap, {shadowColor: palette.shadow}]}>
                <SiteIcon uri={previewImageUri} label={previewTitle} size={64} radius={20} />
              </View>

              <View style={styles.previewTextWrap}>
                <Text style={[styles.previewTitle, {color: palette.textPrimary}]} numberOfLines={1}>
                  {previewTitle}
                </Text>
                {hostname ? (
                  <Text style={[styles.previewHost, {color: palette.textSecondary}]} numberOfLines={1}>
                    {hostname}
                  </Text>
                ) : null}
                <View style={styles.previewHintRow}>
                  <Ionicons
                    name={useCustomIcon ? 'image' : 'checkmark-circle'}
                    size={14}
                    color={palette.accent}
                  />
                  <Text style={[styles.previewHint, {color: palette.accent}]}>
                    {useCustomIcon ? 'Using your own icon' : 'Icon and name found automatically'}
                  </Text>
                </View>
              </View>
            </Animated.View>
          ) : null}

          <View style={styles.iconActionRow}>
            <Pressable
              accessibilityRole="button"
              style={({pressed}) => [
                styles.chip,
                {backgroundColor: palette.backgroundAlt},
                pressed ? styles.pressed : null,
              ]}
              onPress={() => {
                haptics.tap();
                pickCustomIcon();
              }}>
              <Ionicons name="image-outline" size={16} color={palette.textPrimary} />
              <Text style={[styles.chipText, {color: palette.textPrimary}]}>Choose icon</Text>
            </Pressable>
            {useCustomIcon ? (
              <Pressable
                accessibilityRole="button"
                style={({pressed}) => [
                  styles.chip,
                  {backgroundColor: palette.backgroundAlt},
                  pressed ? styles.pressed : null,
                ]}
                onPress={() => {
                  haptics.tap();
                  resetAutoIcon();
                }}>
                <Ionicons name="refresh" size={16} color={palette.textSecondary} />
                <Text style={[styles.chipText, {color: palette.textSecondary}]}>Use site icon</Text>
              </Pressable>
            ) : null}
            {previewImageUri ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={useCustomIcon ? 'Copy icon path' : 'Copy icon link'}
                style={({pressed}) => [
                  styles.chip,
                  {backgroundColor: palette.backgroundAlt},
                  pressed ? styles.pressed : null,
                ]}
                onPress={copyIconPath}>
                <Ionicons name="copy-outline" size={16} color={palette.textSecondary} />
                <Text style={[styles.chipText, {color: palette.textSecondary}]}>
                  {useCustomIcon ? 'Copy path' : 'Copy link'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, {color: palette.textSecondary}]}>Website link</Text>
            <TextInput
              value={url}
              onChangeText={updateUrl}
              placeholder="example.com"
              placeholderTextColor={placeholderColor}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus={!existing}
              keyboardType="url"
              onFocus={() => setFocusedField('url')}
              onBlur={() => setFocusedField(null)}
              style={inputStyle(Boolean(errors.url), focusedField === 'url')}
            />
            {errors.url ? <Text style={[styles.errorText, {color: palette.danger}]}>{errors.url}</Text> : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, {color: palette.textSecondary}]}>Name on your home screen</Text>
            <TextInput
              value={name}
              onChangeText={value => {
                setErrors(prev => ({...prev, name: ''}));
                setNameTouched(true);
                setName(value);
              }}
              placeholder="Optional"
              placeholderTextColor={placeholderColor}
              maxLength={40}
              onFocus={() => setFocusedField('name')}
              onBlur={() => setFocusedField(null)}
              style={inputStyle(Boolean(errors.name), focusedField === 'name')}
            />
            {errors.name ? <Text style={[styles.errorText, {color: palette.danger}]}>{errors.name}</Text> : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, {color: palette.textSecondary}]}>Categories</Text>
            <View style={styles.categoryWrap}>
              {categories.map((category, index) => {
                const selected = categoryIds.includes(category.id);
                return (
                  <Pressable
                    key={category.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{checked: selected}}
                    onPress={() => toggleCategory(category.id)}
                    style={({pressed}) => [
                      styles.chip,
                      selected
                        ? {backgroundColor: palette.accent}
                        : {backgroundColor: palette.backgroundAlt},
                      pressed ? styles.pressed : null,
                    ]}>
                    <Ionicons
                      name={
                        index === 0
                          ? selected
                            ? 'star'
                            : 'star-outline'
                          : selected
                            ? 'checkmark'
                            : 'pricetag-outline'
                      }
                      size={15}
                      color={selected ? palette.accentInk : palette.textSecondary}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.chipText,
                        styles.categoryChipText,
                        {color: selected ? palette.accentInk : palette.textPrimary},
                      ]}>
                      {category.name}
                    </Text>
                  </Pressable>
                );
              })}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  haptics.tap();
                  setShowNewCategory(true);
                }}
                style={({pressed}) => [
                  styles.chip,
                  styles.newCategoryChip,
                  {borderColor: palette.accent},
                  pressed ? styles.pressed : null,
                ]}>
                <Ionicons name="add" size={16} color={palette.accent} />
                <Text style={[styles.chipText, {color: palette.accent}]}>New category</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.toggleGroup, {borderColor: palette.border}]}>
            <View style={[styles.toggleRow, {borderBottomColor: palette.border}, styles.toggleRowDivider]}>
              <View style={styles.toggleTextWrap}>
                <Text style={[styles.toggleTitle, {color: palette.textPrimary}]}>Remember where I left off</Text>
                <Text style={[styles.toggleSubtitle, {color: palette.textSecondary}]}>
                  Reopens the last page and scroll position
                </Text>
              </View>
              <Switch
                value={savePageLocationEnabled}
                onValueChange={toggle(setSavePageLocationEnabled)}
                trackColor={{true: palette.accent, false: palette.border}}
                thumbColor="#FFFFFF"
              />
            </View>

            <View
              style={[
                styles.toggleRow,
                {borderBottomColor: palette.border},
                sessionsSupported || separateSessionEnabled ? styles.toggleRowDivider : null,
              ]}>
              <View style={styles.toggleTextWrap}>
                <Text style={[styles.toggleTitle, {color: palette.textPrimary}]}>Immersive mode</Text>
                <Text style={[styles.toggleSubtitle, {color: palette.textSecondary}]}>
                  Hides the status bar while this app is open
                </Text>
              </View>
              <Switch
                value={immersiveEnabled}
                onValueChange={toggle(setImmersiveEnabled)}
                trackColor={{true: palette.accent, false: palette.border}}
                thumbColor="#FFFFFF"
              />
            </View>

            {sessionsSupported || separateSessionEnabled ? (
              <View style={styles.toggleRow}>
                <View style={styles.toggleTextWrap}>
                  <Text style={[styles.toggleTitle, {color: palette.textPrimary}]}>Separate sign-in</Text>
                  <Text style={[styles.toggleSubtitle, {color: palette.textSecondary}]}>
                    Keeps this app's accounts apart from your other apps
                  </Text>
                </View>
                <Switch
                  value={separateSessionEnabled}
                  onValueChange={toggle(setSeparateSessionEnabled)}
                  trackColor={{true: palette.accent, false: palette.border}}
                  thumbColor="#FFFFFF"
                />
              </View>
            ) : null}

          </View>

          {existing && homeShortcutsAvailable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityHint={`Adds a shortcut that opens ${existing.name} in one tap`}
              style={({pressed}) => [
                styles.homeShortcutRow,
                {borderColor: palette.border},
                pressed ? styles.pressed : null,
              ]}
              onPress={addToHomeScreen}>
              <View style={[styles.homeShortcutIcon, {backgroundColor: palette.accentSoft}]}>
                <Ionicons name="add-circle-outline" size={22} color={palette.accent} />
              </View>
              <View style={styles.toggleTextWrap}>
                <Text style={[styles.toggleTitle, {color: palette.textPrimary}]}>Add to Home Screen</Text>
                <Text style={[styles.toggleSubtitle, {color: palette.textSecondary}]}>
                  One tap opens {existing.name} in WebNest
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={palette.textSecondary} />
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            style={({pressed}) => [
              styles.saveButton,
              {backgroundColor: palette.accent, shadowColor: palette.accent},
              pressed ? styles.pressed : null,
            ]}
            onPress={handleSave}>
            <Text style={[styles.saveButtonText, {color: palette.accentInk}]}>
              {existing ? 'Save changes' : 'Add to my Nest'}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
      <CategoryNameSheet
        visible={showNewCategory}
        title="New category"
        confirmLabel="Create"
        onSubmit={categoryName => {
          const created = addCategory(categoryName);
          if (created) {
            setCategoryIds(current =>
              current.includes(created.id) ? current : [...current, created.id],
            );
          }
          setShowNewCategory(false);
        }}
        onClose={() => setShowNewCategory(false)}
      />
      {showHomeGuide ? (
        <HomeScreenGuideSheet app={existing ?? null} onClose={() => setShowHomeGuide(false)} />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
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
  headerIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  pressed: {
    opacity: 0.85,
    transform: [{scale: 0.97}],
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 16,
  },
  previewCard: {
    borderWidth: 1,
    borderRadius: 26,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  previewIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: {width: 0, height: 8},
    elevation: 4,
  },
  previewTextWrap: {
    flex: 1,
    gap: 2,
  },
  previewTitle: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '800',
  },
  previewHost: {
    fontSize: 13,
    fontWeight: '500',
  },
  previewHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  previewHint: {
    fontSize: 12,
    fontWeight: '700',
  },
  iconActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  chip: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  fieldGroup: {
    gap: 8,
  },
  categoryWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryChipText: {
    maxWidth: 150,
  },
  newCategoryChip: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  fieldLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
  },
  input: {
    borderRadius: 18,
    minHeight: 54,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'android' ? 10 : 0,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  toggleGroup: {
    borderWidth: 1,
    borderRadius: 22,
    overflow: 'hidden',
  },
  toggleRow: {
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  toggleRowDivider: {
    borderBottomWidth: 1,
  },
  toggleTextWrap: {
    flex: 1,
    gap: 2,
  },
  toggleTitle: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '700',
  },
  toggleSubtitle: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '500',
  },
  homeShortcutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  homeShortcutIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButton: {
    marginTop: 8,
    minHeight: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: {width: 0, height: 12},
    shadowOpacity: 0.4,
    shadowRadius: 18,
    elevation: 8,
  },
  saveButtonText: {
    fontSize: 17,
    lineHeight: 21,
    fontWeight: '800',
  },
});
