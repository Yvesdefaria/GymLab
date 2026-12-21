// Adaptador de plataforma (Fase 160 Ola 2, 07b H1/H4): único lugar de la UI,
// hooks, libs y comprobaciones que consulta Capacitor y envuelve sus plugins.
// `data/` conserva solo los registerPlugin/plugins directos de sus puentes.
import { Capacitor } from '@capacitor/core'
import {
  capabilitiesFor,
  type PlatformCapabilities,
  type PlatformName,
} from './capabilities'

export type { PlatformCapabilities, PlatformName }
export { capabilitiesFor }

const readPlatform = (): PlatformName => {
  const raw = Capacitor.getPlatform?.()
  return raw === 'android' || raw === 'ios' ? raw : 'web'
}

export const platformName = (): PlatformName => readPlatform()

export const isNative = (): boolean => Capacitor.isNativePlatform?.() === true

export const capabilities = (): PlatformCapabilities => capabilitiesFor(platformName())

export interface PlatformListenerHandle {
  remove: () => Promise<void> | void
}

export interface PlatformAppInfo {
  version: string
}

export interface PlatformLaunchUrl {
  url?: string
}

export interface PlatformRestoredResult {
  pluginId?: string
  success?: boolean
  data?: { webPath?: string }
}

// Se devuelve el MÓDULO, nunca el plugin: un plugin de Capacitor es un Proxy y, si una
// función async lo devuelve, el runtime le pide `.then` y Capacitor lanza
// «App.then() is not implemented» (regresión vista en e2e, Fase 160 Ola 2).
const loadAppModule = () => import('@capacitor/app')

export const getAppInfo = async (): Promise<PlatformAppInfo> => {
  const info = await (await loadAppModule()).App.getInfo()
  return { version: info.version }
}

export const getLaunchUrl = async (): Promise<PlatformLaunchUrl | null> => {
  const result = await (await loadAppModule()).App.getLaunchUrl()
  return result ?? null
}

export const onAppStateChange = async (
  cb: (state: { isActive: boolean }) => void,
): Promise<PlatformListenerHandle> =>
  (await loadAppModule()).App.addListener('appStateChange', (state) => cb({ isActive: state.isActive }))

export const onAppResume = async (cb: () => void): Promise<PlatformListenerHandle> =>
  (await loadAppModule()).App.addListener('resume', cb)

export const onUrlOpen = async (
  cb: (event: { url: string }) => void,
): Promise<PlatformListenerHandle> =>
  (await loadAppModule()).App.addListener('appUrlOpen', (event) => cb({ url: event.url }))

export const onBackButton = async (
  cb: (event: { canGoBack: boolean }) => void,
): Promise<PlatformListenerHandle> =>
  (await loadAppModule()).App.addListener('backButton', (event) => cb({ canGoBack: event.canGoBack }))

export const onAppRestoredResult = async (
  cb: (result: PlatformRestoredResult) => void,
): Promise<PlatformListenerHandle> =>
  (await loadAppModule()).App.addListener('appRestoredResult', (event) =>
    cb({
      pluginId: event.pluginId,
      success: event.success,
      data: event.data as { webPath?: string } | undefined,
    }),
  )

export const exitApp = async (): Promise<void> => (await loadAppModule()).App.exitApp()

export interface NativePhotoResult {
  webPath?: string
  path?: string
}

export const takePhoto = async (options: { quality?: number }): Promise<NativePhotoResult> => {
  const { Camera } = await import('@capacitor/camera')
  return Camera.takePhoto(options)
}

export const chooseFromGallery = async (
  options: { quality?: number },
): Promise<NativePhotoResult[]> => {
  const { Camera } = await import('@capacitor/camera')
  const { results } = await Camera.chooseFromGallery(options)
  return results
}

export const convertFileSrc = (path: string): string => Capacitor.convertFileSrc(path)

export interface GalleryAlbum {
  identifier: string
  name: string
}

export const listGalleryAlbums = async (): Promise<GalleryAlbum[]> => {
  const { Media } = await import('@capacitor-community/media')
  const { albums } = await Media.getAlbums()
  return albums.map(({ identifier, name }) => ({ identifier, name }))
}

export const createGalleryAlbum = async (name: string): Promise<void> => {
  const { Media } = await import('@capacitor-community/media')
  await Media.createAlbum({ name })
}

export const savePhotoToGallery = async (input: {
  path: string
  albumIdentifier?: string
  fileName?: string
}): Promise<void> => {
  const { Media } = await import('@capacitor-community/media')
  await Media.savePhoto(input)
}

export const vibrateNative = async (duration: number): Promise<void> => {
  const { Haptics } = await import('@capacitor/haptics')
  await Haptics.vibrate({ duration })
}

export const writeCacheFile = async (input: {
  path: string
  data: string
}): Promise<{ uri: string }> => {
  const { Directory, Filesystem } = await import('@capacitor/filesystem')
  const { uri } = await Filesystem.writeFile({
    path: input.path,
    data: input.data,
    directory: Directory.Cache,
  })
  return { uri }
}

export const writeCacheTextFile = async (input: {
  path: string
  data: string
}): Promise<{ uri: string }> => {
  const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem')
  const { uri } = await Filesystem.writeFile({
    path: input.path,
    data: input.data,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  })
  return { uri }
}

export const listCacheFileNames = async (): Promise<string[]> => {
  const { Directory, Filesystem } = await import('@capacitor/filesystem')
  const { files } = await Filesystem.readdir({ path: '', directory: Directory.Cache })
  return files.map((file) => file.name)
}

export const deleteCacheFile = async (name: string): Promise<void> => {
  const { Directory, Filesystem } = await import('@capacitor/filesystem')
  await Filesystem.deleteFile({ path: name, directory: Directory.Cache })
}

export const shareFiles = async (input: {
  files: string[]
  title?: string
  dialogTitle?: string
}): Promise<void> => {
  const { Share } = await import('@capacitor/share')
  await Share.share(input)
}
