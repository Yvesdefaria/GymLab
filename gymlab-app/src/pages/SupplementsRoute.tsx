import { useSupplements } from '@/hooks/useSupplements'
import { SupplementsPage } from './SupplementsPage'

export const SupplementsRoute = () => {
  const { supplements, addSupplement, updateSupplement, deleteSupplement } = useSupplements()
  return (
    <SupplementsPage
      supplements={supplements}
      onAdd={(s) => {
        void addSupplement(s)
      }}
      onUpdate={(id, changes) => {
        void updateSupplement(id, changes)
      }}
      onDelete={(id) => {
        void deleteSupplement(id)
      }}
    />
  )
}
