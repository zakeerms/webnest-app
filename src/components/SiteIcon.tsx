import React, {useEffect, useMemo, useState} from 'react';
import {Image, StyleSheet, View} from 'react-native';
import {useCachedIconUri} from '../services/iconCache';
import {useWebNestStore} from '../store/useWebNestStore';
import {classifyIconBytes, iconShapeKey as shapeKey, IconShape} from '../utils/iconShape';
import {normalizeImageUri} from '../utils/imageUri';
import {PlaceholderIcon} from './PlaceholderIcon';

/** White tile behind see-through icons, in light and dark mode alike (like iOS does). */
const PADDED_BACKING = '#FFFFFF';
const PADDED_SCALE = 0.72;
const DETECT_TIMEOUT_MS = 8000;

const inFlight = new Set<string>();

const detectShape = async (uri: string): Promise<IconShape> => {
  // Photos picked from the library are full pictures, so let them fill the tile.
  if (uri.startsWith('file:') || uri.startsWith('content:') || uri.startsWith('ph:')) {
    return 'full';
  }
  if (!/^https?:/i.test(uri)) {
    return 'padded';
  }
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('timeout')), DETECT_TIMEOUT_MS),
  );
  const response = await Promise.race([fetch(uri), timeout]);
  const buffer = await response.arrayBuffer();
  return classifyIconBytes(new Uint8Array(buffer));
};

/** Looks up (once per icon, then remembered) whether the icon should fill its tile. */
const useIconShape = (uri: string | null): IconShape | null => {
  const shape = useWebNestStore(state => (uri ? state.iconShapes[shapeKey(uri)] : undefined));
  const setIconShape = useWebNestStore(state => state.setIconShape);

  useEffect(() => {
    if (!uri || shape || inFlight.has(uri)) {
      return;
    }
    inFlight.add(uri);
    detectShape(uri)
      .then(result => setIconShape(shapeKey(uri), result))
      .catch(() => undefined) // try again next launch
      .finally(() => inFlight.delete(uri));
  }, [setIconShape, shape, uri]);

  return shape ?? null;
};

interface SiteIconProps {
  uri: string | null | undefined;
  /** Site name, used for the letter tile when there's no icon. */
  label: string;
  size: number;
  radius: number;
}

/**
 * A site's icon as a tile. Solid square icons fill the whole tile; icons with see-through
 * parts sit padded on white so dark logos stay visible in dark mode. No icon (or one that
 * fails to load) shows a coloured letter tile.
 */
export const SiteIcon = ({uri, label, size, radius}: SiteIconProps) => {
  const iconUri = useMemo(() => normalizeImageUri(uri), [uri]);
  const [failed, setFailed] = useState(false);
  const shape = useIconShape(failed ? null : iconUri);
  // Draw the copy saved on the phone when there is one (no download on every launch).
  const displayUri = useCachedIconUri(failed ? null : iconUri);

  useEffect(() => setFailed(false), [iconUri]);

  if (!iconUri || failed) {
    return <PlaceholderIcon size={size} rounded={radius} label={label} />;
  }

  // Until the shape is known, show it padded (the safe look for every kind of icon).
  const full = shape === 'full';
  const inner = full ? size : Math.round(size * PADDED_SCALE);

  return (
    <View
      style={[
        styles.tile,
        {width: size, height: size, borderRadius: radius, backgroundColor: PADDED_BACKING},
      ]}>
      {displayUri ? (
        <Image
          source={{uri: displayUri}}
          style={{width: inner, height: inner, borderRadius: full ? radius : Math.round(radius * 0.4)}}
          resizeMode={full ? 'cover' : 'contain'}
          onError={() => setFailed(true)}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
