// F148.7 (Q7/Q9): exportar mis datos desde el login o las ventanas de solo lectura.
// Solo lee y descarga: no modifica datos del usuario y por eso no pasa por la guardia.
import { useCallback } from 'react'
import { exportBackup } from '@/data/maintenance/exportBackup'
import { downloadBackup } from '@/data/maintenance/delivery'

export const useExportMyData = () => {
  const exportMyData = useCallback(async () => {
    const backup = await exportBackup()
    await downloadBackup(backup)
  }, [])
  return { exportMyData }
}
