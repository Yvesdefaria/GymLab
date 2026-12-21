// Provider único de ajustes: un store por app, una sola live query de meta.settings.
import { useState, type ReactNode } from 'react'
import { SettingsStoreContext, createSettingsStore } from './settingsStore'

export const SettingsProvider = ({ children }: { children: ReactNode }) => {
  const [store] = useState(() => createSettingsStore())
  return <SettingsStoreContext.Provider value={store}>{children}</SettingsStoreContext.Provider>
}
