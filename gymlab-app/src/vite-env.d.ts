/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

// F148.4: Supabase EU (URL del proyecto y clave publishable). Si faltan, authRepo
// responde error tipado `not-configured` (no rompe el import ni el arranque).
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
}
