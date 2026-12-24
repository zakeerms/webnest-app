import {useEffect, useState} from 'react';
import NetInfo from '@react-native-community/netinfo';

export const useConnectivity = (): boolean => {
  const [isConnected, setIsConnected] = useState(true);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      setIsConnected(Boolean(state.isConnected && state.isInternetReachable !== false));
    });

    NetInfo.fetch().then(state => {
      setIsConnected(Boolean(state.isConnected && state.isInternetReachable !== false));
    });

    return unsubscribe;
  }, []);

  return isConnected;
};

export const getCurrentConnectivity = async (): Promise<boolean> => {
  const state = await NetInfo.fetch();
  return Boolean(state.isConnected && state.isInternetReachable !== false);
};
