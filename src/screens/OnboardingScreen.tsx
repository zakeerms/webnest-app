import React, {type ComponentProps, useCallback, useEffect, useRef, useState} from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Edge, SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context';
import {GlowBackground} from '../components/GlowBackground';
import {RootStackParamList} from '../navigation/types';
import {useWebNestStore} from '../store/useWebNestStore';
import {darkPalette as dark} from '../theme/palette';
import {haptics} from '../utils/haptics';

// RN's core SafeAreaView is iOS-only; this one also pads below the Android status bar.
// Bottom is excluded on Android because the bottom inset is applied manually.
const SAFE_EDGES: Edge[] = Platform.OS === 'ios'
  ? ['top', 'bottom', 'left', 'right']
  : ['top', 'left', 'right'];

type Props = NativeStackScreenProps<RootStackParamList, 'Onboarding'>;
type IoniconName = ComponentProps<typeof Ionicons>['name'];

type Slide = {
  id: string;
  title: string;
  description: string;
  heroIcon: IoniconName;
  heroColor: string;
};

const LOGO_IMAGE = require('../assets/images/webnest-logo.png');

const SLIDES: Slide[] = [
  {
    id: 'save',
    title: 'Your favourite sites, as real apps.',
    description: 'Paste a link once. WebNest finds the icon and name and puts it in your Nest.',
    heroIcon: 'apps',
    heroColor: '#6C4DFF',
  },
  {
    id: 'launch',
    title: 'Full screen. No browser bars.',
    description: 'Every site opens edge to edge. Tap the thin line on the side to hop back to your apps.',
    heroIcon: 'expand',
    heroColor: '#E85D3A',
  },
  {
    id: 'offline',
    title: 'Picks up right where you left off.',
    description: 'Reopen the exact page you were on, even after you close WebNest.',
    heroIcon: 'bookmark',
    heroColor: '#0B8584',
  },
];

// Real site logos floating around the hero icon, a different set on each slide.
type Satellite = {icon: IoniconName; color: string; tint?: string};
const SATELLITE_SETS: Record<string, Satellite[]> = {
  save: [
    {icon: 'logo-youtube', color: '#FF0033'},
    {icon: 'logo-github', color: '#24292F'},
    {icon: 'logo-instagram', color: '#D62976'},
    {icon: 'logo-linkedin', color: '#0A66C2'},
  ],
  launch: [
    {icon: 'logo-reddit', color: '#FF4500'},
    {icon: 'logo-figma', color: '#1E1E1E'},
    {icon: 'logo-discord', color: '#5865F2'},
    {icon: 'logo-whatsapp', color: '#25D366'},
  ],
  offline: [
    {icon: 'logo-google', color: '#FFFFFF', tint: '#4285F4'},
    {icon: 'logo-medium', color: '#111111'},
    {icon: 'logo-pinterest', color: '#E60023'},
    {icon: 'logo-slack', color: '#4A154B'},
  ],
};
const SATELLITE_SLOTS = [
  {size: 64, left: 0, top: 30, rotate: '-12deg', delay: 0},
  {size: 54, left: 18, top: 150, rotate: '8deg', delay: 400},
  {size: 58, right: 4, top: 8, rotate: '10deg', delay: 200},
  {size: 50, right: 14, top: 148, rotate: '-8deg', delay: 600},
];

const Floating = ({
  children,
  delay,
  style,
}: {
  children?: React.ReactNode;
  delay: number;
  style: object;
}) => {
  const t = useSharedValue(0);

  useEffect(() => {
    t.value = withDelay(
      delay,
      withRepeat(withTiming(1, {duration: 2600, easing: Easing.inOut(Easing.sin)}), -1, true),
    );
  }, [delay, t]);

  const animated = useAnimatedStyle(() => ({transform: [{translateY: -8 * t.value}]}));

  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
};

const Hero = ({slide}: {slide: Slide}) => (
  <View style={styles.hero} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {SATELLITE_SLOTS.map((slot, index) => {
      const logo = SATELLITE_SETS[slide.id][index];
      return (
        <Floating
          key={index}
          delay={slot.delay}
          style={[
            styles.satellite,
            {
              width: slot.size,
              height: slot.size,
              borderRadius: slot.size * 0.32,
              backgroundColor: logo.color,
              left: slot.left,
              right: slot.right,
              top: slot.top,
              transform: [{rotate: slot.rotate}],
            },
          ]}>
          <Animated.View key={`${slide.id}-${index}`} entering={FadeIn.duration(300)}>
            <Ionicons name={logo.icon} size={Math.round(slot.size * 0.52)} color={logo.tint ?? '#FFFFFF'} />
          </Animated.View>
        </Floating>
      );
    })}
    <Floating delay={150} style={styles.heroCenter}>
      <Animated.View
        key={slide.id}
        entering={FadeIn.duration(300)}
        style={[styles.heroTile, {backgroundColor: slide.heroColor, shadowColor: slide.heroColor}]}>
        <Ionicons name={slide.heroIcon} size={46} color="#FFFFFF" />
      </Animated.View>
    </Floating>
  </View>
);

const Dot = ({active}: {active: boolean}) => {
  const width = useSharedValue(active ? 26 : 8);

  useEffect(() => {
    width.value = withSpring(active ? 26 : 8, {damping: 18, stiffness: 220});
  }, [active, width]);

  const animated = useAnimatedStyle(() => ({width: width.value}));

  return <Animated.View style={[styles.dot, active ? styles.dotActive : null, animated]} />;
};

export const OnboardingScreen = ({navigation}: Props) => {
  const insets = useSafeAreaInsets();
  const {width} = useWindowDimensions();
  const setOnboardingCompleted = useWebNestStore(state => state.setOnboardingCompleted);

  const [phase, setPhase] = useState<'splash' | 'slides'>('splash');
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList<Slide>>(null);

  const logoScale = useSharedValue(0.7);
  const logoOpacity = useSharedValue(0);

  useEffect(() => {
    logoOpacity.value = withTiming(1, {duration: 420});
    logoScale.value = withSpring(1, {damping: 11, stiffness: 140});

    const timer = setTimeout(() => setPhase('slides'), 1500);
    return () => clearTimeout(timer);
  }, [logoOpacity, logoScale]);

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{scale: logoScale.value}],
  }));

  const completeOnboarding = useCallback(() => {
    haptics.success();
    setOnboardingCompleted(true);
    navigation.replace('Home');
  }, [navigation, setOnboardingCompleted]);

  const goToSlide = (nextIndex: number) => {
    if (nextIndex >= SLIDES.length) {
      completeOnboarding();
      return;
    }

    haptics.select();
    listRef.current?.scrollToIndex({index: nextIndex, animated: true});
    setIndex(nextIndex);
  };

  const isLast = index === SLIDES.length - 1;
  const slide = SLIDES[index];

  if (phase === 'splash') {
    return (
      <View style={styles.root}>
        <GlowBackground intense forceDark />
        <Animated.View exiting={FadeOut.duration(260)} style={styles.splashContainer}>
          <Animated.Image source={LOGO_IMAGE} resizeMode="contain" style={[styles.splashLogo, logoStyle]} />
          <Animated.Text entering={FadeInDown.delay(250).duration(420)} style={styles.splashTitle}>
            WebNest
          </Animated.Text>
          <Animated.Text entering={FadeInDown.delay(380).duration(420)} style={styles.splashSubtitle}>
            Your sites, as real apps
          </Animated.Text>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <GlowBackground intense forceDark />
      <SafeAreaView edges={SAFE_EDGES} style={styles.flex}>
        <FlatList
          ref={listRef}
          data={SLIDES}
          keyExtractor={item => item.id}
          renderItem={({item}) => (
            <View style={[styles.slidePage, {width}]}>
              <Hero slide={item} />
            </View>
          )}
          horizontal
          pagingEnabled
          bounces={false}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={event => {
            const next = Math.round(event.nativeEvent.contentOffset.x / width);
            if (next !== index) {
              haptics.select();
              setIndex(next);
            }
          }}
        />

        <View style={[styles.bottomWrap, {paddingBottom: Math.max(insets.bottom + 12, 22)}]}>
          <Animated.View key={slide.id} entering={FadeInDown.duration(380)} style={styles.copy}>
            <Text style={styles.title}>{slide.title}</Text>
            <Text style={styles.description}>{slide.description}</Text>
          </Animated.View>

          <View style={styles.dotRow}>
            {SLIDES.map((item, dotIndex) => (
              <Dot key={item.id} active={dotIndex === index} />
            ))}
          </View>

          <View style={styles.buttonRow}>
            {!isLast ? (
              <Pressable
                accessibilityRole="button"
                onPress={completeOnboarding}
                style={({pressed}) => [styles.skipButton, pressed ? styles.pressed : null]}>
                <Text style={styles.skipText}>Skip</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => goToSlide(index + 1)}
              style={({pressed}) => [styles.ctaButton, pressed ? styles.pressed : null]}>
              <Text style={styles.ctaText}>{isLast ? 'Get started' : 'Continue'}</Text>
              <Ionicons name={isLast ? 'sparkles' : 'arrow-forward'} size={20} color={dark.background} />
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: dark.background,
  },
  flex: {
    flex: 1,
  },
  splashContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  splashLogo: {
    width: 200,
    height: 200,
  },
  splashTitle: {
    marginTop: 14,
    color: dark.textPrimary,
    fontSize: 40,
    lineHeight: 46,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  splashSubtitle: {
    marginTop: 6,
    color: dark.textSecondary,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  slidePage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    width: 250,
    height: 230,
  },
  satellite: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: {width: 0, height: 10},
    elevation: 8,
  },
  heroCenter: {
    position: 'absolute',
    left: 75,
    top: 62,
  },
  heroTile: {
    width: 100,
    height: 100,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.6,
    shadowRadius: 22,
    shadowOffset: {width: 0, height: 14},
    elevation: 12,
  },
  bottomWrap: {
    paddingHorizontal: 22,
    gap: 22,
  },
  copy: {
    gap: 10,
  },
  title: {
    color: dark.textPrimary,
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  description: {
    color: '#C9C4DD',
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '500',
  },
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(244, 242, 255, 0.3)',
  },
  dotActive: {
    backgroundColor: dark.textPrimary,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  skipButton: {
    height: 58,
    paddingHorizontal: 24,
    borderRadius: 29,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipText: {
    color: dark.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  ctaButton: {
    flex: 1,
    height: 58,
    borderRadius: 29,
    backgroundColor: dark.textPrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: {
    color: dark.background,
    fontSize: 17,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.85,
    transform: [{scale: 0.97}],
  },
});
