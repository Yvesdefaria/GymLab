// Guías EN para medir zonas con cinta y pliegues cutáneos (los labels ya viven en i18n).
// El seed guarda las guías en español; este overlay se aplica en render cuando el idioma es EN.
import type { AppLanguage } from '@/contracts/language'

export const BODY_ZONE_GUIDES_EN: Record<string, string> = {
  cuello:
    'Stand tall with your head straight facing forward. Place the tape just below the Adam\'s apple and close it horizontally without tilting it.',
  hombros:
    'Stand with your arms relaxed at your sides. Measure the widest point of your deltoids across the shoulders.',
  pecho:
    'With your arms relaxed, wrap the tape around your torso at nipple level (men) or just below the chest (women). Read at the end of an exhale.',
  cintura:
    'Find the narrowest point of your torso, above the navel. At the end of an exhale, close the tape there, horizontally.',
  abdomen:
    'Measure at navel level with the tape horizontal and against the skin. Read at the end of an exhale.',
  caderas:
    'Stand with your feet together and wrap the tape around the widest part of your glutes. This is usually the measurement that exceeds your waist.',
  biceps_izq:
    'Arm relaxed hanging by your side. Measure the fullest point of the biceps, halfway up the arm.',
  biceps_der:
    'Arm relaxed hanging by your side. Measure the fullest point of the biceps, halfway up the arm.',
  antebrazo_izq:
    'Arm relaxed with the palm facing up. Measure the widest part of the forearm, just below the elbow.',
  antebrazo_der:
    'Arm relaxed with the palm facing up. Measure the widest part of the forearm, just below the elbow.',
  muneca_izq:
    'Measure the narrowest part of the wrist, just below the thumb bone.',
  muneca_der:
    'Measure the narrowest part of the wrist, just below the thumb bone.',
  muslo_izq:
    'Stand with your weight evenly distributed and the leg relaxed. Measure the widest part of the thigh, just below the glute.',
  muslo_der:
    'Stand with your weight evenly distributed and the leg relaxed. Measure the widest part of the thigh, just below the glute.',
  pantorrilla_izq:
    'Stand with your feet slightly apart. Measure the fullest point of the calf.',
  pantorrilla_der:
    'Stand with your feet slightly apart. Measure the fullest point of the calf.',
  tobillo_izq:
    'Measure the narrowest part of the ankle, just above the bone prominence.',
  tobillo_der:
    'Measure the narrowest part of the ankle, just above the bone prominence.',
}

export const SKINFOLD_GUIDES_EN: Record<string, string> = {
  triceps:
    'Vertical fold on the back of the arm, midway between the shoulder (acromion) and the elbow (olecranon). Arm relaxed.',
  subescapular:
    'Diagonal fold (following the natural skin lines), 1-2 cm below the lower angle of the shoulder blade.',
  suprailiaco:
    'Diagonal fold just above the hip crest, on the mid-axillary line.',
  abdominal:
    'Vertical fold about 2-3 cm to the right of the navel. Relax your abdomen.',
  muslo:
    'Vertical fold on the front of the thigh, midway between the hip and the kneecap. Leg relaxed, weight on the other leg.',
  pectoral:
    'Diagonal fold from the nipple toward the armpit, on the anterior axillary line, about 1-2 cm lateral to the nipple (in men).',
  axilar:
    'Vertical fold on the mid-axillary line, at sternum level (xiphoid process). Arm relaxed.',
}

// Devuelve la guía EN si existe; undefined deja que el llamador use la guía ES.
export const localizeBodyGuide = (
  kind: 'zone' | 'fold',
  key: string,
  lang: AppLanguage
): string | undefined => {
  if (lang !== 'en') return undefined
  const map = kind === 'zone' ? BODY_ZONE_GUIDES_EN : SKINFOLD_GUIDES_EN
  return map[key]
}
