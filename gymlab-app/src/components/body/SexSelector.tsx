// Selector de sexo para la composición corporal: persistencia en meta, autocontenido.
import { useTranslation } from 'react-i18next'
import { FilterChips } from '@/components/ui/FilterChips'
import { useMetaValue } from '@/hooks/useMetaValue'
import { useMetaActions } from '@/hooks/useMetaActions'
import { BODY_SEX_KEY } from '@/domain/profileMeta'
import type { Sex } from '@/domain/types'

export const SexSelector = () => {
  const { t } = useTranslation()
  const sex = useMetaValue<Sex>(BODY_SEX_KEY, 'male')
  const { setJson } = useMetaActions()

  return (
    <FilterChips<'male' | 'female'>
      options={(['male', 'female'] as Sex[]).map((s) => ({
        value: s,
        label: t(s === 'male' ? 'comun.hombre' : 'comun.mujer'),
      }))}
      value={sex}
      onChange={(s) => {
        if (s) void setJson(BODY_SEX_KEY, s)
      }}
      ariaLabel={t('comun.sexo')}
      allowDeselect={false}
      grow
      className="gap-2"
    />
  )
}
