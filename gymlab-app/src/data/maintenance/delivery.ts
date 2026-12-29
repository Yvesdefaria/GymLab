// Entrega del backup (07a D5): la rama nativa escribe en Cache y abre el share sheet
// del sistema (el WebView de Android no maneja descargas ni navigator.share); en web
// se mantiene el <a download> de siempre.
import {
  deleteCacheFile,
  isNative,
  listCacheFileNames,
  shareFiles,
  writeCacheTextFile,
} from '@/platform'
import { toLocalDateStr } from '@/domain/dates'
import type { BackupFile } from './backupFormat'

// Día local: con el día UTC, una copia hecha de noche salía con la fecha de mañana (F160).
export const backupFileName = (now: Date = new Date()): string =>
  `gymlab-backup-${toLocalDateStr(now)}.json`

// Barrido de exports anteriores: la limpieza se difiere al PRÓXIMO export para no
// correr carrera con la app receptora (R3-BACKUP-CLEANUP: borrar justo después de
// `Share.share` puede dejar sin archivo a quien todavía lo está leyendo). El
// archivo recién compartido queda en Cache hasta el siguiente barrido.
const clearStaleBackupExports = async (): Promise<void> => {
  try {
    const files = await listCacheFileNames()
    await Promise.all(
      files
        .filter((name) => name.startsWith('gymlab-backup-') && name.endsWith('.json'))
        .map((name) => deleteCacheFile(name).catch(() => {})),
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
  const { uri } = await writeCacheTextFile({ path: backupFileName(), data: json })
  await shareFiles({ title: 'GymLab', dialogTitle: 'GymLab', files: [uri] })
}

// Entrega del backup: ramifica por plataforma. La entrega NO se verifica; el
// copy del flujo pide guardar el archivo antes de continuar (spec §4.2).
export const downloadBackup = async (backup: BackupFile): Promise<void> => {
  // Compacto: los backups con fotos crecen y la indentación no aporta nada.
  const json = JSON.stringify(backup)
  if (isNative()) {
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
