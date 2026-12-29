// F148.7 (Q12): «Reintentar» comprueba otra vez el servidor y, si responde, lleva al login.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { LegacyWindowValue } from './legacyWindowContext'

export const useRetryGrace = (value: LegacyWindowValue | null) => {
  const navigate = useNavigate()
  const [retrying, setRetrying] = useState(false)
  const inFlight = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const retry = useCallback(async () => {
    if (!value || inFlight.current) return
    inFlight.current = true
    setRetrying(true)
    const reachable = await value.retryGrace()
    inFlight.current = false
    // Si el usuario ya salió de la pantalla, no se lo lleva a otra.
    if (!mounted.current) return
    setRetrying(false)
    if (reachable) navigate('/cuenta/iniciar-sesion')
  }, [value, navigate])

  return { retrying, retry }
}
