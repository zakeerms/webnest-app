import React, {createContext, useCallback, useContext, useMemo, useState} from 'react';

interface DockVisibilityContextValue {
  isDockHidden: boolean;
  setDockHidden: (hidden: boolean) => void;
  hideDock: () => void;
  showDock: () => void;
}

const DockVisibilityContext = createContext<DockVisibilityContextValue | undefined>(undefined);

export const DockVisibilityProvider = ({children}: {children: React.ReactNode}) => {
  const [isDockHidden, setDockHiddenState] = useState(false);

  const setDockHidden = useCallback((hidden: boolean) => {
    setDockHiddenState(hidden);
  }, []);

  const hideDock = useCallback(() => {
    setDockHiddenState(true);
  }, []);

  const showDock = useCallback(() => {
    setDockHiddenState(false);
  }, []);

  const value = useMemo(
    () => ({
      isDockHidden,
      setDockHidden,
      hideDock,
      showDock,
    }),
    [hideDock, isDockHidden, setDockHidden, showDock],
  );

  return <DockVisibilityContext.Provider value={value}>{children}</DockVisibilityContext.Provider>;
};

export const useDockVisibility = () => {
  const context = useContext(DockVisibilityContext);
  if (!context) {
    throw new Error('useDockVisibility must be used inside DockVisibilityProvider');
  }

  return context;
};
