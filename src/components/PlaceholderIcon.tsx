import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {pickTileColor} from '../theme/palette';

interface PlaceholderIconProps {
  label: string;
  size: number;
  rounded?: number;
}

/** Bold letter tile for a site without a usable icon. */
export const PlaceholderIcon = ({label, size, rounded = 22}: PlaceholderIconProps) => {
  const {bg, ink} = pickTileColor(label);
  const firstLetter = label.trim().charAt(0).toUpperCase() || 'W';

  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: rounded,
          backgroundColor: bg,
        },
      ]}>
      <View style={[styles.shine, {borderTopLeftRadius: rounded, borderTopRightRadius: rounded}]} />
      <Text style={[styles.letter, {color: ink, fontSize: Math.max(16, Math.floor(size * 0.42))}]}>
        {firstLetter}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  shine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  letter: {
    fontWeight: '800',
    letterSpacing: -0.5,
  },
});
