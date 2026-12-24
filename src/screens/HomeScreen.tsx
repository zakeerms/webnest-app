import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Alert,
  Animated as RNAnimated,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  PanResponder,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import Animated, {FadeInDown} from 'react-native-reanimated';
import {Swipeable} from 'react-native-gesture-handler';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Edge, SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context';
import {AppTile} from '../components/AppTile';
import {CategoryNameSheet} from '../components/CategoryNameSheet';
import {SortablePillRow} from '../components/SortablePillRow';
import {pruneIconCache} from '../services/iconCache';
import {DockMenu} from '../components/DockMenu';
import {useDockVisibility} from '../components/DockVisibilityContext';
import {EmptyState} from '../components/EmptyState';
import {GlowBackground} from '../components/GlowBackground';
import {SiteIcon} from '../components/SiteIcon';
import {SortableGrid} from '../components/SortableGrid';
import {RootStackParamList} from '../navigation/types';
import {sortAppsByOrder, useWebNestStore} from '../store/useWebNestStore';
import {ThemePalette} from '../theme/palette';
import {useAppTheme} from '../theme/useAppTheme';
import {WebAppItem} from '../types/models';
import {haptics} from '../utils/haptics';
import {
  ALL_SITES_FILTER,
  NEWEST_FILTER,
  RECENT_FILTER,
  buildHomePills,
  filterAppsForHome,
  launchHomeFilter,
  resolveHomeFilter,
} from '../utils/homeFilters';
import {getHostnameFromUrl} from '../utils/urlNormalizer';

const greetingForNow = (): string => {
  const hour = new Date().getHours();
  if (hour < 5) {
    return 'Up late?';
  }
  if (hour < 12) {
    return 'Good morning';
  }
  if (hour < 18) {
    return 'Good afternoon';
  }
  return 'Good evening';
};

// How long the welcome pop-in runs. It plays once, on the first launch after install.
const INTRO_WINDOW_MS = 1400;

/** True only the first time the home screen opens after install. */
const shouldPlayIntro = (): boolean =>
  useWebNestStore.persist.hasHydrated() && !useWebNestStore.getState().introSeen;

// RN's core SafeAreaView is iOS-only; this one also pads below the Android status bar.
// Bottom is excluded on Android because the bottom inset is applied manually.
const SAFE_EDGES: Edge[] = Platform.OS === 'ios'
  ? ['top', 'bottom', 'left', 'right']
  : ['top', 'left', 'right'];

const HEADER_HORIZONTAL = 16;
const TILE_GAP = 10;
const TILE_COLUMNS = 4;
/** Label + spacing under each icon in the grid (matches AppTile's label and margin). */
const TILE_LABEL_SPACE = 41;
const PULL_TO_SEARCH_THRESHOLD = -84;
const ALPHABET_INDEX = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  '#',
];

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;
type AppSearchSection = {
  title: string;
  data: WebAppItem[];
};
type SpotlightTab = 'active' | 'trash';

interface SpotlightIconProps {
  app: WebAppItem;
  size: number;
  rounded: number;
  palette?: ThemePalette;
}

interface MiniIconProps {
  color: string;
}


const SpotlightIcon = ({app, size, rounded}: SpotlightIconProps) => (
  <SiteIcon uri={app.faviconUrl} label={app.name} size={size} radius={rounded} />
);

const SearchFieldSearchIcon = ({color}: MiniIconProps) => (
  <View style={styles.searchFieldIconWrap}>
    <View style={[styles.searchFieldIconCircle, {borderColor: color}]} />
    <View style={[styles.searchFieldIconHandle, {backgroundColor: color}]} />
  </View>
);


const filterAppsByQuery = (apps: WebAppItem[], rawQuery: string) => {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return apps;
  }

  return apps.filter(item => {
    const hostname = getHostnameFromUrl(item.url).toLowerCase();
    return (
      item.name.toLowerCase().includes(query) ||
      hostname.includes(query) ||
      item.url.toLowerCase().includes(query)
    );
  });
};

export const HomeScreen = ({navigation}: Props) => {
  const {palette, isDark} = useAppTheme();
  const insets = useSafeAreaInsets();
  const {width} = useWindowDimensions();
  const {isDockHidden, setDockHidden} = useDockVisibility();

  const apps = useWebNestStore(state => state.apps);
  const settings = useWebNestStore(state => state.settings);
  const deleteApp = useWebNestStore(state => state.deleteApp);
  const restoreApp = useWebNestStore(state => state.restoreApp);
  const deleteAppPermanently = useWebNestStore(state => state.deleteAppPermanently);
  const reorderApps = useWebNestStore(state => state.reorderApps);
  const setLauncherTitle = useWebNestStore(state => state.setLauncherTitle);
  const [titleDraft, setTitleDraft] = useState(settings.launcherTitle);
  const recentAppIds = useWebNestStore(state => state.recentAppIds);
  const markAppLaunched = useWebNestStore(state => state.markAppLaunched);
  const categories = useWebNestStore(state => state.categories);
  const storedHomeFilter = useWebNestStore(state => state.homeFilter);
  const setHomeFilter = useWebNestStore(state => state.setHomeFilter);
  const pillOrder = useWebNestStore(state => state.pillOrder);
  const setPillOrder = useWebNestStore(state => state.setPillOrder);
  const addCategory = useWebNestStore(state => state.addCategory);
  const renameCategory = useWebNestStore(state => state.renameCategory);
  const deleteCategory = useWebNestStore(state => state.deleteCategory);
  const markIntroSeen = useWebNestStore(state => state.markIntroSeen);
  const homeFilter = resolveHomeFilter(storedHomeFilter, categories);
  const homePills = useMemo(() => buildHomePills(categories, pillOrder), [categories, pillOrder]);
  const [categorySheet, setCategorySheet] = useState<
    {mode: 'create'} | {mode: 'edit'; id: string; name: string} | null
  >(null);

  const [editMode, setEditMode] = useState(false);
  const [spotlightVisible, setSpotlightVisible] = useState(false);
  const [spotlightTab, setSpotlightTab] = useState<SpotlightTab>('active');
  const [spotlightQuery, setSpotlightQuery] = useState('');
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  // Once per launch, a little after start-up: forget saved icons no site uses any more.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (useWebNestStore.persist.hasHydrated()) {
        pruneIconCache(useWebNestStore.getState().apps.map(app => app.faviconUrl));
      }
    }, 15000);
    return () => clearTimeout(timer);
  }, []);

  // Each launch opens on Favorites when it has sites, otherwise on All.
  useEffect(() => {
    const pickLaunchFilter = () => {
      const state = useWebNestStore.getState();
      state.setHomeFilter(
        launchHomeFilter(
          state.apps.filter(app => !app.trash),
          state.categories[0]?.id,
        ),
      );
    };
    if (useWebNestStore.persist.hasHydrated()) {
      pickLaunchFilter();
      return;
    }
    return useWebNestStore.persist.onFinishHydration(pickLaunchFilter);
  }, []);

  // Welcome animations play once after install; every later launch opens straight to a still
  // home screen so nothing moves while people look for a site.
  const [playIntro] = useState(shouldPlayIntro);
  const [introActive, setIntroActive] = useState(playIntro);
  const greeting = useMemo(greetingForNow, []);

  useEffect(() => {
    if (!useWebNestStore.persist.hasHydrated()) {
      return useWebNestStore.persist.onFinishHydration(() => markIntroSeen());
    }
    if (!playIntro) {
      markIntroSeen();
      return;
    }
    const timer = setTimeout(() => {
      setIntroActive(false);
      markIntroSeen();
    }, INTRO_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [markIntroSeen, playIntro]);

  const spotlightInputRef = useRef<TextInput>(null);
  const spotlightListRef = useRef<SectionList<WebAppItem, AppSearchSection>>(null);
  const pullOffsetRef = useRef(0);

  const sortedApps = useMemo(() => sortAppsByOrder(apps), [apps]);
  const activeApps = useMemo(() => sortedApps.filter(item => !item.trash), [sortedApps]);
  const trashApps = useMemo(() => sortedApps.filter(item => item.trash), [sortedApps]);

  const appById = useMemo(() => {
    const map = new Map<string, WebAppItem>();
    sortedApps.forEach(item => map.set(item.id, item));
    return map;
  }, [sortedApps]);

  const recentApps = useMemo(() => {
    return recentAppIds
      .map(id => appById.get(id) || null)
      .filter((item): item is WebAppItem => item !== null && !item.trash);
  }, [appById, recentAppIds]);
  const primaryDockApp = recentApps[0] ?? activeApps[0] ?? null;

  const visibleApps = useMemo(
    () => filterAppsForHome(activeApps, homeFilter, recentAppIds, categories),
    [activeApps, categories, homeFilter, recentAppIds],
  );
  const selectedPill = homePills.find(pill => pill.id === homeFilter) ?? homePills[0];

  const sortedActiveAppsByName = useMemo(
    () => [...activeApps].sort((a, b) => a.name.localeCompare(b.name, undefined, {sensitivity: 'base'})),
    [activeApps],
  );
  const sortedTrashAppsByName = useMemo(
    () => [...trashApps].sort((a, b) => a.name.localeCompare(b.name, undefined, {sensitivity: 'base'})),
    [trashApps],
  );

  const spotlightSections = useMemo<AppSearchSection[]>(() => {
    const query = spotlightQuery.trim();
    const sourceApps = spotlightTab === 'active' ? sortedActiveAppsByName : sortedTrashAppsByName;
    const source = query ? filterAppsByQuery(sourceApps, query) : sourceApps;

    if (query) {
      if (!source.length) {
        return [];
      }
      return [{title: '', data: source}];
    }

    const grouped = new Map<string, WebAppItem[]>();
    source.forEach(item => {
      const firstChar = item.name.trim().charAt(0).toUpperCase();
      const sectionKey = /^[A-Z]$/.test(firstChar) ? firstChar : '#';
      const list = grouped.get(sectionKey) ?? [];
      list.push(item);
      grouped.set(sectionKey, list);
    });

    return ALPHABET_INDEX.filter(letter => grouped.has(letter)).map(letter => ({
      title: letter,
      data: grouped.get(letter) || [],
    }));
  }, [spotlightQuery, spotlightTab, sortedActiveAppsByName, sortedTrashAppsByName]);

  const tileCellWidth = Math.floor((width - HEADER_HORIZONTAL * 2) / TILE_COLUMNS);
  const tileSize = Math.max(52, Math.min(74, Math.floor(tileCellWidth * 0.76) - TILE_GAP / 2));
  const searchFooterPaddingStyle = useMemo(
    () => ({
      paddingBottom: keyboardVisible ? 6 : Math.max(insets.bottom - 4, 4),
    }),
    [insets.bottom, keyboardVisible],
  );

  // Spotlight (search / trash) colours follow the Nest Glow theme.
  const sp = useMemo(
    () => ({
      surface: {backgroundColor: palette.card},
      surfaceBorder: {backgroundColor: palette.glass, borderColor: palette.glassBorder},
      text: {color: palette.textPrimary},
      muted: {color: palette.textSecondary},
      divider: {backgroundColor: palette.border},
      tabRail: {backgroundColor: isDark ? palette.cardElevated : palette.backgroundAlt},
      tabActive: {backgroundColor: palette.card},
      accentText: {color: palette.accent},
      disabledText: {color: palette.border},
      primaryAction: {backgroundColor: palette.accent},
      dangerAction: {backgroundColor: palette.danger},
    }),
    [isDark, palette],
  );

  useEffect(() => {
    if (!spotlightVisible) {
      setSpotlightQuery('');
      setSpotlightTab('active');
      setKeyboardVisible(false);
    }
  }, [spotlightVisible]);

  useEffect(() => {
    setDockHidden(spotlightVisible);
    return () => setDockHidden(false);
  }, [setDockHidden, spotlightVisible]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (!spotlightVisible || spotlightSections.length === 0) {
      return;
    }

    const scrollTimer = setTimeout(() => {
      spotlightListRef.current?.scrollToLocation({
        sectionIndex: 0,
        itemIndex: 0,
        viewPosition: 0,
        animated: false,
      });
    }, 0);

    return () => clearTimeout(scrollTimer);
  }, [spotlightVisible, spotlightSections, spotlightQuery, spotlightTab]);

  const closeSpotlight = () => {
    Keyboard.dismiss();
    setSpotlightVisible(false);
  };
  const closeSpotlightRef = useRef(closeSpotlight);
  closeSpotlightRef.current = closeSpotlight;

  // Swipe right on the search screen to go back, like any other iPhone screen.
  const spotlightSwipeX = useRef(new RNAnimated.Value(0)).current;
  const spotlightSwipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          g.dx > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderMove: (_, g) => spotlightSwipeX.setValue(Math.max(0, g.dx)),
        onPanResponderRelease: (_, g) => {
          if (g.dx > 90 || (g.dx > 30 && g.vx > 0.5)) {
            haptics.tap();
            RNAnimated.timing(spotlightSwipeX, {
              toValue: 420,
              duration: 160,
              useNativeDriver: true,
            }).start(() => closeSpotlightRef.current());
            return;
          }
          RNAnimated.spring(spotlightSwipeX, {toValue: 0, useNativeDriver: true}).start();
        },
        onPanResponderTerminate: () =>
          RNAnimated.spring(spotlightSwipeX, {toValue: 0, useNativeDriver: true}).start(),
      }),
    [spotlightSwipeX],
  );

  useEffect(() => {
    if (spotlightVisible) {
      spotlightSwipeX.setValue(0);
    }
  }, [spotlightSwipeX, spotlightVisible]);

  const openSpotlight = () => {
    if (!settings.searchEnabled || spotlightVisible) {
      return;
    }

    if (editMode) {
      setEditMode(false);
    }

    haptics.tap();
    setSpotlightTab('active');
    setSpotlightVisible(true);
  };

  const handlePullSearch = () => {
    if (pullOffsetRef.current <= PULL_TO_SEARCH_THRESHOLD) {
      openSpotlight();
    }
  };

  const openApp = (appId: string) => {
    const selectedApp = appById.get(appId);
    if (!selectedApp || selectedApp.trash) {
      return;
    }

    markAppLaunched(appId);
    closeSpotlight();
    navigation.navigate('Browser', {appId});
  };

  const handleDelete = (appId: string, appName: string) => {
    Alert.alert('Move to Trash', `Move "${appName}" to Trash?`, [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Move',
        style: 'destructive',
        onPress: () => deleteApp(appId),
      },
    ]);
  };

  const handleEditApp = (appId: string) => {
    closeSpotlight();
    navigation.navigate('AddEdit', {appId});
  };

  const handleRestoreApp = (appId: string) => {
    haptics.tap();
    restoreApp(appId);
  };

  const handleDeletePermanently = (appId: string, appName: string) => {
    Alert.alert('Delete permanently', `"${appName}" will be removed from Trash forever.`, [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteAppPermanently(appId),
      },
    ]);
  };

  const openDockCenter = () => {
    if (primaryDockApp) {
      openApp(primaryDockApp.id);
      return;
    }

    navigation.navigate('AddEdit');
  };

  const onListScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    pullOffsetRef.current = event.nativeEvent.contentOffset.y;
  };

  const selectPill = (id: string) => {
    if (id === homeFilter) {
      return;
    }
    haptics.select();
    setHomeFilter(id);
  };

  const submitCategorySheet = (name: string) => {
    if (categorySheet?.mode === 'edit') {
      renameCategory(categorySheet.id, name);
    } else {
      const created = addCategory(name);
      if (created) {
        setHomeFilter(created.id);
      }
    }
    setCategorySheet(null);
  };

  const confirmDeleteCategory = () => {
    if (categorySheet?.mode !== 'edit') {
      return;
    }
    const {id, name} = categorySheet;
    Alert.alert(`Delete "${name}"?`, 'Your sites stay in WebNest. Only this list is removed.', [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteCategory(id);
          setCategorySheet(null);
        },
      },
    ]);
  };

  const emptyFilterMessage =
    homeFilter === RECENT_FILTER
      ? 'Sites you open will show up here.'
      : homeFilter === NEWEST_FILTER
        ? 'Sites you add will show up here.'
        : `Nothing in ${selectedPill.label} yet. Edit a site and pick ${selectedPill.label} to add it.`;

  // The home title can be renamed in edit mode. It lives in settings, so it is part of
  // every backup (export / copy) and comes back on import.
  const commitTitle = () => {
    setLauncherTitle(titleDraft);
  };
  const titleDraftRef = useRef(titleDraft);
  titleDraftRef.current = titleDraft;
  useEffect(() => {
    if (editMode) {
      // Start from the saved title each time editing begins (it may have been imported).
      setTitleDraft(useWebNestStore.getState().settings.launcherTitle);
    } else if (titleDraftRef.current !== useWebNestStore.getState().settings.launcherTitle) {
      // Tapping Done while still typing saves the title too.
      setLauncherTitle(titleDraftRef.current);
    }
  }, [editMode, setLauncherTitle]);

  const renderHeader = () => (
    <View style={styles.header}>
      <Animated.View
        entering={playIntro ? FadeInDown.duration(420) : undefined}
        style={styles.titleRow}>
        <View style={styles.titleTextWrap}>
          <Text style={[styles.greeting, {color: palette.textSecondary}]}>
            {editMode ? 'Drag to reorder · tap − to remove' : greeting}
          </Text>
          {editMode ? (
            <View style={[styles.titleEditRow, {borderBottomColor: palette.accent}]}>
              <TextInput
                value={titleDraft}
                onChangeText={setTitleDraft}
                onEndEditing={commitTitle}
                onSubmitEditing={commitTitle}
                placeholder="Name your home"
                placeholderTextColor={palette.textSecondary}
                accessibilityLabel="Home screen title"
                maxLength={24}
                returnKeyType="done"
                autoCorrect={false}
                selectTextOnFocus
                style={[styles.title, styles.titleInput, {color: palette.textPrimary}]}
              />
              <Ionicons name="pencil" size={18} color={palette.accent} />
            </View>
          ) : (
            <Text style={[styles.title, {color: palette.textPrimary}]} numberOfLines={1}>
              {settings.launcherTitle || 'My Nest'}
            </Text>
          )}
        </View>
        {activeApps.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={editMode ? 'Done editing' : 'Edit layout'}
            onPress={() => {
              haptics.tap();
              setEditMode(current => !current);
            }}
            style={({pressed}) => [
              editMode ? styles.doneButton : styles.glassIconButton,
              editMode
                ? {backgroundColor: palette.accent}
                : {backgroundColor: palette.glass, borderColor: palette.glassBorder},
              pressed ? styles.pressed : null,
            ]}>
            {editMode ? (
              <Text style={[styles.doneText, {color: palette.accentInk}]}>Done</Text>
            ) : (
              <Ionicons name="create-outline" size={20} color={palette.textPrimary} />
            )}
          </Pressable>
        ) : null}
      </Animated.View>

      {settings.searchEnabled && !editMode ? (
        <Animated.View entering={playIntro ? FadeInDown.delay(60).duration(420) : undefined}>
          <Pressable
            accessibilityRole="search"
            accessibilityLabel="Search your sites"
            onPress={openSpotlight}
            style={({pressed}) => [
              styles.searchPill,
              {backgroundColor: palette.glass, borderColor: palette.glassBorder},
              pressed ? styles.pressed : null,
            ]}>
            <Ionicons name="search" size={18} color={palette.textSecondary} />
            <Text style={[styles.searchPillText, {color: palette.textSecondary}]}>
              Search your sites
            </Text>
          </Pressable>
        </Animated.View>
      ) : null}

      {activeApps.length && !editMode ? (
        <Animated.View entering={playIntro ? FadeInDown.delay(120).duration(420) : undefined}>
          <SortablePillRow
            pills={homePills}
            selectedId={homeFilter}
            starredId={categories[0]?.id}
            onSelect={selectPill}
            onHold={id => {
              const pill = homePills.find(item => item.id === id);
              if (pill?.editable) {
                haptics.press();
                setCategorySheet({mode: 'edit', id: pill.id, name: pill.label});
              }
            }}
            onReorder={ids => {
              haptics.soft();
              setPillOrder(ids);
            }}
            onAdd={() => {
              haptics.tap();
              setCategorySheet({mode: 'create'});
            }}
            onDragStart={haptics.press}
            onSlotChange={haptics.select}
          />
        </Animated.View>
      ) : null}

      {activeApps.length ? (
        <Text style={[styles.sectionLabel, styles.allSitesLabel, {color: palette.textSecondary}]}>
          {editMode || homeFilter === ALL_SITES_FILTER ? 'All sites' : selectedPill.label}
        </Text>
      ) : null}
    </View>
  );

  const renderGrid = () => {
    if (!activeApps.length) {
      return (
        // Distinct keys: React must not reuse the empty list as the 4-column grid, because
        // FlatList throws when numColumns changes on a mounted list.
        <FlatList
          key="empty"
          data={[]}
          renderItem={null}
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={<EmptyState onPressAdd={() => navigation.navigate('AddEdit')} />}
          contentContainerStyle={styles.listContent}
        />
      );
    }

    if (editMode) {
      return (
        <SortableGrid
          data={activeApps}
          keyExtractor={item => item.id}
          columns={TILE_COLUMNS}
          cellWidth={tileCellWidth}
          rowHeight={tileSize + TILE_LABEL_SPACE}
          contentContainerStyle={styles.listContent}
          header={renderHeader()}
          onDragStart={haptics.press}
          onSlotChange={haptics.select}
          onDragEnd={orderedIds => {
            haptics.soft();
            reorderApps(orderedIds);
          }}
          renderItem={(item, {isActive}) => (
            <AppTile
              item={item}
              size={tileSize}
              cellWidth={tileCellWidth}
              editMode={editMode}
              isActive={isActive}
              onPress={() => null}
              onLongPress={() => null}
              onDelete={() => handleDelete(item.id, item.name)}
              onEdit={() => navigation.navigate('AddEdit', {appId: item.id})}
            />
          )}
        />
      );
    }

    return (
      <FlatList
        key="grid"
        data={visibleApps}
        keyExtractor={item => item.id}
        numColumns={TILE_COLUMNS}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={renderHeader}
        showsVerticalScrollIndicator={false}
        onScroll={onListScroll}
        onScrollEndDrag={handlePullSearch}
        scrollEventThrottle={16}
        bounces
        alwaysBounceVertical
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <View style={styles.filterEmpty}>
            <Ionicons
              name={homeFilter === categories[0]?.id ? 'star-outline' : 'albums-outline'}
              size={28}
              color={palette.textSecondary}
            />
            <Text style={[styles.filterEmptyText, {color: palette.textSecondary}]}>
              {emptyFilterMessage}
            </Text>
          </View>
        }
        renderItem={({item, index}) => (
          <AppTile
            item={item}
            size={tileSize}
            cellWidth={tileCellWidth}
            introIndex={introActive ? index : null}
            editMode={false}
            onPress={() => openApp(item.id)}
            onLongPress={() => {
              haptics.press();
              setEditMode(true);
            }}
            onDelete={() => handleDelete(item.id, item.name)}
            onEdit={() => navigation.navigate('AddEdit', {appId: item.id})}
          />
        )}
      />
    );
  };

  const hasSearchQuery = spotlightQuery.trim().length > 0;
  const showAlphabetRail = !hasSearchQuery && spotlightSections.length > 0;

  const jumpToLetter = (letter: string) => {
    const sectionIndex = spotlightSections.findIndex(section => section.title === letter);
    if (sectionIndex < 0) {
      return;
    }

    spotlightListRef.current?.scrollToLocation({
      sectionIndex,
      itemIndex: 0,
      viewOffset: keyboardVisible ? 12 : 126,
      animated: true,
    });
  };

  const handleSearchClose = () => {
    if (hasSearchQuery) {
      setSpotlightQuery('');
      return;
    }
    closeSpotlight();
  };

  const renderAppRow = ({
    item,
    index,
    section,
  }: {
    item: WebAppItem;
    index: number;
    section: AppSearchSection;
  }) => {
    const isFirst = index === 0;
    const isLast = index === section.data.length - 1;
    const hostname = getHostnameFromUrl(item.url).toLowerCase();
    const showSubtitle = hostname.length > 0;
    const isTrashTab = spotlightTab === 'trash';
    let swipeable: Swipeable | null = null;

    const closeSwipe = () => {
      swipeable?.close();
    };

    const handleRowDelete = () => {
      closeSwipe();
      if (isTrashTab) {
        handleDeletePermanently(item.id, item.name);
        return;
      }

      haptics.tap();
      deleteApp(item.id);
    };

    const renderRightActions = () => (
      <View
        style={[
          styles.swipeActionsWrap,
          isFirst ? styles.swipeActionsFirst : null,
          isLast ? styles.swipeActionsLast : null,
          isFirst && isLast ? styles.swipeActionsSingle : null,
        ]}>
        {isTrashTab ? (
          <Pressable
            style={[styles.swipeActionButton, sp.primaryAction]}
            onPress={() => {
              closeSwipe();
              handleRestoreApp(item.id);
            }}>
            <Text style={styles.swipeActionText}>Undo</Text>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.swipeActionButton, sp.primaryAction]}
            onPress={() => {
              closeSwipe();
              handleEditApp(item.id);
            }}>
            <Text style={styles.swipeActionText}>Edit</Text>
          </Pressable>
        )}

        <Pressable
          style={[styles.swipeActionButton, sp.dangerAction]}
          onPress={handleRowDelete}>
          <Text style={styles.swipeActionText}>
            {isTrashTab ? 'Delete' : 'Trash'}
          </Text>
        </Pressable>
      </View>
    );

    return (
      <Swipeable
        ref={ref => {
          swipeable = ref;
        }}
        overshootRight={false}
        friction={2.2}
        rightThreshold={28}
        containerStyle={[
          styles.appRowSwipeWrap,
          sp.surface,
          isFirst ? styles.appRowFirst : null,
          isLast ? styles.appRowLast : null,
          isFirst && isLast ? styles.appRowSingle : null,
        ]}
        renderRightActions={renderRightActions}>
        <Pressable
          style={({pressed}) => [
            styles.appRow,
            sp.surface,
            pressed ? styles.appRowPressed : null,
          ]}
          disabled={isTrashTab}
          onPress={isTrashTab ? undefined : () => openApp(item.id)}>
          <View style={styles.appRowIconWrap}>
            <SpotlightIcon app={item} size={40} rounded={11} palette={palette} />
          </View>
          <View style={styles.appRowTextWrap}>
            <Text style={[styles.appRowTitle, sp.text]} numberOfLines={1}>
              {item.name}
            </Text>
            {showSubtitle ? (
              <Text style={[styles.appRowSubtitle, sp.muted]} numberOfLines={1}>
                {hostname}
              </Text>
            ) : null}
          </View>
          {isTrashTab ? null : (
            <View style={styles.rowChevronWrap}>
              <Ionicons name="chevron-forward" size={16} color={palette.textSecondary} />
            </View>
          )}
          {!isLast ? <View style={[styles.appRowDivider, sp.divider]} /> : null}
        </Pressable>
      </Swipeable>
    );
  };

  return (
    <SafeAreaView edges={SAFE_EDGES} style={[styles.safeArea, {backgroundColor: palette.background}]}>
      <GlowBackground />

      <View style={styles.gridContainer}>{renderGrid()}</View>

      <DockMenu
        mode={isDark ? 'dark' : 'light'}
        activeItem="dashboard"
        centerActive={false}
        centerImageUri={primaryDockApp?.faviconUrl ?? null}
        centerFallbackLabel={primaryDockApp?.name ?? 'WebNest'}
        bottomInset={insets.bottom}
        hidden={isDockHidden}
        animateIn={playIntro}
        onPressDashboard={() => {
          closeSpotlight();
          if (editMode) {
            setEditMode(false);
          }
        }}
        onPressAdd={() => navigation.navigate('AddEdit')}
        onPressCenter={openDockCenter}
        onPressSearch={openSpotlight}
        onPressSettings={() => navigation.navigate('Settings')}
      />

      <Modal
        visible={spotlightVisible}
        animationType="fade"
        transparent
        // Draw under the Android status and navigation bars; otherwise the home screen's
        // own glow shows through those strips and looks like a second background.
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={closeSpotlight}>
        <KeyboardAvoidingView
          style={styles.spotlightOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <GlowBackground />
          {/* A Modal is its own window, so safe-area views inside it read 0 on iPhone and the
              back button ended up under the clock. Pad with the screen's real insets instead. */}
          <RNAnimated.View
            {...spotlightSwipe.panHandlers}
            style={[
              styles.spotlightSafeArea,
              {
                paddingTop: insets.top,
                paddingLeft: Math.max(insets.left, 22),
                paddingRight: Math.max(insets.right, 22),
                transform: [{translateX: spotlightSwipeX}],
              },
            ]}>
            <View style={styles.spotlightHeader}>
              <View style={styles.spotlightTopBar}>
                <Pressable
                  style={[styles.spotlightBackButton, sp.surfaceBorder]}
                  onPress={closeSpotlight}
                  accessibilityRole="button"
                  accessibilityLabel="Close search">
                  <Ionicons name="chevron-back" size={22} color={palette.textPrimary} />
                </Pressable>
                <Text style={[styles.spotlightTopTitle, sp.text]}>Your sites</Text>
                <View style={styles.spotlightTopSpacer} />
              </View>

              <View style={styles.spotlightTabsWrap}>
                <View style={[styles.spotlightTabsRail, sp.tabRail]}>
                  <Pressable
                    style={[
                      styles.spotlightTabButton,
                      spotlightTab === 'active' ? [styles.spotlightTabButtonActive, sp.tabActive] : null,
                    ]}
                    onPress={() => {
                      Keyboard.dismiss();
                      haptics.select();
                      setSpotlightTab('active');
                    }}>
                    <Text
                      style={[
                        styles.spotlightTabText,
                        sp.muted,
                        spotlightTab === 'active' ? [styles.spotlightTabTextActive, sp.text] : null,
                      ]}>
                      Active
                    </Text>
                  </Pressable>

                  <Pressable
                    style={[
                      styles.spotlightTabButton,
                      spotlightTab === 'trash' ? [styles.spotlightTabButtonActive, sp.tabActive] : null,
                    ]}
                    onPress={() => {
                      Keyboard.dismiss();
                      haptics.select();
                      setSpotlightTab('trash');
                    }}>
                    <Text
                      style={[
                        styles.spotlightTabText,
                        sp.muted,
                        spotlightTab === 'trash' ? [styles.spotlightTabTextActive, sp.text] : null,
                      ]}>
                      Trash
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>

            <View style={styles.spotlightListWrap}>
              <SectionList
                ref={spotlightListRef}
                sections={spotlightSections}
                keyExtractor={item => item.id}
                stickySectionHeadersEnabled={false}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[
                  styles.spotlightListContent,
                  showAlphabetRail ? styles.spotlightListContentWithIndex : null,
                ]}
                ListEmptyComponent={
                  <View style={styles.noResultState}>
                    <Text style={[styles.noResultTitle, sp.text]}>
                      {hasSearchQuery
                        ? 'No matches'
                        : spotlightTab === 'trash'
                          ? 'Trash is empty'
                          : 'No apps'}
                    </Text>
                    <Text style={[styles.noResultSubtitle, sp.muted]}>
                      {hasSearchQuery
                        ? 'Try another app name or website hostname.'
                        : spotlightTab === 'trash'
                          ? 'Swipe left on an app to move it here.'
                          : 'Add apps from the home screen to see them here.'}
                    </Text>
                  </View>
                }
                renderSectionHeader={({section}) => (
                  hasSearchQuery || !section.title ? null : (
                    <Text style={[styles.alphaSectionTitle, sp.muted]}>{section.title}</Text>
                  )
                )}
                renderItem={renderAppRow}
              />
            </View>

            {showAlphabetRail ? (
              <View style={styles.alphaRail}>
                {ALPHABET_INDEX.map(letter => {
                  const isEnabled = spotlightSections.some(section => section.title === letter);
                  return (
                    <Pressable
                      key={letter}
                      style={styles.alphaRailTouch}
                      disabled={!isEnabled}
                      onPress={() => jumpToLetter(letter)}>
                      <Text style={[styles.alphaRailText, sp.accentText, isEnabled ? null : sp.disabledText]}>
                        {letter}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <View
              style={[
                styles.searchFooterRow,
                searchFooterPaddingStyle,
                keyboardVisible ? null : styles.searchFooterRowCompact,
              ]}>
              <View
                style={[
                  styles.searchFooterField,
                  sp.surface,
                  {borderColor: palette.border},
                  keyboardVisible ? null : styles.searchFooterFieldCompact,
                ]}>
                <SearchFieldSearchIcon color={palette.textPrimary} />
                <View style={styles.searchFooterInputWrap}>
                  <TextInput
                    ref={spotlightInputRef}
                    value={spotlightQuery}
                    onChangeText={setSpotlightQuery}
                    placeholder="Search your sites"
                    placeholderTextColor={palette.textSecondary}
                    style={[styles.searchFooterInput, sp.text]}
                    returnKeyType="search"
                    autoCapitalize="none"
                    autoCorrect={false}
                    clearButtonMode="while-editing"
                  />
                </View>
              </View>

              {keyboardVisible ? (
                <Pressable
                  style={[styles.searchFooterCloseButton, sp.surface, {borderColor: palette.border}]}
                  onPress={handleSearchClose}
                  accessibilityRole="button"
                  accessibilityLabel={hasSearchQuery ? 'Clear search' : 'Close search'}>
                  <Ionicons name="close" size={22} color={palette.textPrimary} />
                </Pressable>
              ) : null}
            </View>
          </RNAnimated.View>
        </KeyboardAvoidingView>
      </Modal>

      <CategoryNameSheet
        visible={categorySheet !== null}
        title={categorySheet?.mode === 'edit' ? 'Rename category' : 'New category'}
        initialName={categorySheet?.mode === 'edit' ? categorySheet.name : ''}
        confirmLabel={categorySheet?.mode === 'edit' ? 'Save' : 'Create'}
        destructiveLabel={
          categorySheet?.mode === 'edit' && categorySheet.id !== categories[0]?.id
            ? 'Delete category'
            : undefined
        }
        onDestructive={confirmDeleteCategory}
        onSubmit={submitCategorySheet}
        onClose={() => setCategorySheet(null)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    paddingTop: 14,
    paddingBottom: 6,
    gap: 18,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 6,
  },
  titleTextWrap: {
    flex: 1,
    gap: 2,
  },
  greeting: {
    fontSize: 14,
    fontWeight: '600',
  },
  title: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  titleEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: 2,
    marginRight: 14,
  },
  titleInput: {
    flex: 1,
    padding: 0,
    margin: 0,
    height: 46,
  },
  glassIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButton: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
    transform: [{scale: 0.97}],
  },
  searchPill: {
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    marginHorizontal: 6,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchPillText: {
    fontSize: 15,
    fontWeight: '500',
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  allSitesLabel: {
    paddingHorizontal: 6,
    marginBottom: 2,
  },
  filterEmpty: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 40,
    paddingHorizontal: 40,
  },
  filterEmptyText: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
    textAlign: 'center',
  },
  gridContainer: {
    flex: 1,
  },
  listContent: {
    paddingTop: 4,
    paddingHorizontal: HEADER_HORIZONTAL,
    paddingBottom: 130,
  },
  spotlightOverlay: {
    flex: 1,
  },
  spotlightSafeArea: {
    flex: 1,
  },
  spotlightHeader: {
    paddingTop: 4,
    marginBottom: 6,
  },
  spotlightTopBar: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  spotlightBackButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#E7E8EB',
    borderWidth: 1.5,
    borderColor: '#F6F7FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotlightTopTitle: {
    flex: 1,
    textAlign: 'center',
    color: '#0C1017',
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  spotlightTopSpacer: {
    width: 54,
  },
  spotlightTabsWrap: {
    alignItems: 'center',
  },
  spotlightTabsRail: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    borderRadius: 24,
    backgroundColor: '#E8E9EC',
  },
  spotlightTabButton: {
    minWidth: 90,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  spotlightTabButtonActive: {
    backgroundColor: '#F8F8FA',
  },
  spotlightTabText: {
    color: '#727785',
    fontSize: 15,
    lineHeight: 18,
    fontWeight: '600',
  },
  spotlightTabTextActive: {
    color: '#0C1017',
  },
  spotlightListWrap: {
    flex: 1,
  },
  spotlightListContent: {
    paddingBottom: 12,
    paddingHorizontal: 10,
  },
  spotlightListContentWithIndex: {
    paddingRight: 30,
  },
  alphaSectionTitle: {
    color: '#8B8E96',
    fontSize: 17,
    lineHeight: 20,
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 8,
    paddingHorizontal: 8,
  },
  appRowSwipeWrap: {
    overflow: 'hidden',
    backgroundColor: '#F7F7F8',
  },
  appRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7F7F8',
    minHeight: 66,
    paddingVertical: 8,
    paddingHorizontal: 20,
  },
  appRowFirst: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
  },
  appRowLast: {
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    marginBottom: 12,
  },
  appRowSingle: {
    borderRadius: 26,
  },
  appRowPressed: {
    opacity: 0.78,
  },
  appRowIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  appRowTextWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  appRowTitle: {
    color: '#070B12',
    fontSize: 15,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: 0,
  },
  appRowSubtitle: {
    color: '#7D828E',
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '400',
    marginTop: 1,
    textTransform: 'lowercase',
  },
  rowChevronWrap: {
    width: 20,
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginLeft: 8,
  },
  appRowDivider: {
    position: 'absolute',
    left: 72,
    right: 20,
    bottom: 0,
    height: 1,
    backgroundColor: '#DDDEE2',
  },
  swipeActionsWrap: {
    width: 160,
    flexDirection: 'row',
  },
  swipeActionsFirst: {
    borderTopRightRadius: 26,
  },
  swipeActionsLast: {
    borderBottomRightRadius: 26,
  },
  swipeActionsSingle: {
    borderRadius: 26,
  },
  swipeActionButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    lineHeight: 17,
    fontWeight: '700',
  },
  alphaRail: {
    position: 'absolute',
    right: 12,
    top: 148,
    bottom: 76,
    justifyContent: 'space-between',
    alignItems: 'center',
    width: 16,
    zIndex: 2,
  },
  alphaRailTouch: {
    minHeight: 16,
    justifyContent: 'center',
  },
  alphaRailText: {
    color: '#3E80E8',
    fontSize: 13,
    lineHeight: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  noResultState: {
    minHeight: 240,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  noResultTitle: {
    color: '#151A22',
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  noResultSubtitle: {
    color: '#6D7482',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    textAlign: 'center',
  },
  searchFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 8,
    paddingTop: 10,
    paddingHorizontal: 4,
  },
  searchFooterRowCompact: {
    justifyContent: 'center',
  },
  searchFooterField: {
    flex: 1,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#F7F7F9',
    borderWidth: 1,
    borderColor: '#FDFDFE',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  searchFooterFieldCompact: {
    flex: 0,
    width: '90%',
    maxWidth: 420,
  },
  searchFieldIconWrap: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  searchFieldIconCircle: {
    width: 14,
    height: 14,
    borderRadius: 999,
    borderWidth: 2.8,
  },
  searchFieldIconHandle: {
    position: 'absolute',
    width: 7.2,
    height: 2.8,
    borderRadius: 2,
    right: 0.5,
    bottom: 1.2,
    transform: [{rotate: '45deg'}],
  },
  searchFooterInputWrap: {
    flex: 1,
  },
  searchFooterInput: {
    color: '#0B1118',
    fontSize: 17,
    lineHeight: 21,
    fontWeight: '600',
    paddingVertical: 0,
  },
  searchFooterCloseButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#F7F7F9',
    borderWidth: 1,
    borderColor: '#FDFDFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  searchFooterCloseGlyph: {
    color: '#0F141C',
    fontSize: 20,
    lineHeight: 22,
    fontWeight: '700',
  },
});
