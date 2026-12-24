import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useAppTheme} from '../theme/useAppTheme';

interface OfflinePillProps {
  isConnected: boolean;
}

export const OfflinePill = ({isConnected}: OfflinePillProps) => {
  const {palette} = useAppTheme();

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: isConnected ? palette.pillOnline : palette.pillOffline,
        },
      ]}>
      <Text style={styles.text}>{isConnected ? 'Connected' : 'Offline'}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: 'flex-end',
  },
  text: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.25,
  },
});
