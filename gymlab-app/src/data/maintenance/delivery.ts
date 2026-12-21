// Entrega del backup (07a D5): la rama nativa escribe en Cache y abre el share sheet
// del sistema (el WebView de Android no maneja descargas ni navigator.share); en web
// se mantiene el <a download> de siempre.
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import type { BackupFile } from './backupFormat'

const backupFileName = (): string =>
  `gymlab-backup-${new Date().toISOString().slice(0, 10)}.json`

// Barrido de exports anteriores: la limpieza se difiere al PRÓXIMO export para no
// correr carrera con la app receptora (R3-BACKUP-CLEANUP: borrar justo después de
// `Share.share` puede dejar sin archivo a quien todavía lo está leyendo). El
// archivo recién compartido queda en Cache hasta el siguiente barrido.
const clearStaleBackupExports = async (): Promise<void> => {
  try {
    const { files } = await Filesystem.readdir({ path: '', directory: Directory.Cache })
    await Promise.all(
      files
        .filter((file) => file.name.startsWith('gymlab-backup-') && file.name.endsWith('.json'))
        .map((file) =>
          Filesystem.deleteFile({ path: file.name, directory: Directory.Cache }).catch(() => {}),
        ),
    )
  } catch {
    // Best-effort: un listado fallido no bloquea la entrega.
  }
}

// Nativo: escribe el JSON como texto UTF-8 en Cache (compartible por el
// FileProvider por defecto) y abre el share sheet para guardar/compartir.
const downloadNative = async (json: string): Promise<void> => {
  // Antes de escribir el nuevo: los exports viejos ya no están en uso (sus shares
  // resolvieron hace rato y el nombre es único por día).
  await clearStaleBackupExports()
  const { uri } = await Filesystem.writeFile({
    path: backupFileName(),
    data: json,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  })
  await Share.share({ title: 'GymLab', dialogTitle: 'GymLab', files: [uri] })
}

// Entrega del backup: ramifica por plataforma. La entrega NO se verifica; el
// copy del flujo pide guardar el archivo antes de continuar (spec §4.2).
export const downloadBackup = async (backup: BackupFile): Promise<void> => {
  // Compacto: los backups con fotos crecen y la indentación no aporta nada.
  const json = JSON.stringify(backup)
  if (Capacitor.isNativePlatform()) {
    await downloadNative(json)
    return
  }
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = backupFileName()
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
