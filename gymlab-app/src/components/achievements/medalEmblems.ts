// Emblemas sólidos (silueta blanca) de la chapa-medalla, uno por icono del
// catálogo de logros. Caja 24×24; el padre pone fill blanco y filo oscuro.
// Los recortes internos usan el color del campo para leerse como grabado.
export const MEDAL_EMBLEMS: Record<string, string> = {
  Flame:
    '<path d="M12.6 1.6c1.7 4.3 5.6 5.9 5.6 11.6a6.2 6.2 0 0 1-12.4 0c0-3 1.7-4.8 3-7.1.5 2.1 1.5 3.5 3 4.4.6-2.3.2-5.3.8-8.9Z"/>' +
    '<path d="M12 9.2c1 1.4 2.2 2.1 2.2 4.2a2.7 2.7 0 0 1-5.2.6c.8.6 1.6.7 2.4.4-.4-1.3-.2-2.8.6-4.2Z" fill="#0b0c0e" opacity=".28"/>',
  Footprints:
    '<ellipse cx="8.6" cy="15" rx="3.5" ry="5.8"/>' +
    '<ellipse cx="15.4" cy="10" rx="3.5" ry="5.8"/>' +
    '<circle cx="6.6" cy="7" r="1.5"/><circle cx="9.9" cy="7" r="1.5"/>' +
    '<circle cx="13.4" cy="2" r="1.5"/><circle cx="16.7" cy="2" r="1.5"/>',
  Trophy:
    '<path d="M6 3h12v5a6 6 0 0 1-12 0V3Z"/>' +
    '<path d="M6 4.5H2.6v1.8c0 2.5 1.6 4.1 4.1 4.1V4.5Z"/>' +
    '<path d="M18 4.5h3.4v1.8c0 2.5-1.6 4.1-4.1 4.1V4.5Z"/>' +
    '<path d="M10.4 14h3.2v3h-3.2Z"/><rect x="7" y="17.6" width="10" height="2.6" rx="1"/>',
  Crown:
    '<path d="M3 19 4.7 7l4.4 4L12 4l2.9 7 4.4-4L21 19H3Z"/>' +
    '<rect x="3.4" y="19.6" width="17.2" height="2.2" rx=".7"/>',
  Target:
    '<circle cx="12" cy="12" r="9.4"/>' +
    '<circle cx="12" cy="12" r="5.8" fill="#0b0c0e"/>' +
    '<circle cx="12" cy="12" r="2.7"/>',
  BarChart3:
    '<rect x="3" y="12.4" width="4.6" height="8.6" rx="1.2"/>' +
    '<rect x="9.7" y="7.4" width="4.6" height="13.6" rx="1.2"/>' +
    '<rect x="16.4" y="3" width="4.6" height="18" rx="1.2"/>',
  CalendarCheck:
    '<rect x="3" y="4.6" width="18" height="16.4" rx="2.6"/>' +
    '<rect x="3" y="4.6" width="18" height="4.4" rx="2.2" fill="#0b0c0e"/>' +
    '<path d="M7.6 13.6l2.7 2.7 5.6-5.6" fill="none" stroke="#0b0c0e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M7 1.8v4M17 1.8v4" fill="none" stroke="#f5f8fc" stroke-width="2.2" stroke-linecap="round"/>',
  Repeat:
    '<path d="M5 10.2a4.2 4.2 0 0 1 4.2-4.2h5l-1.9-1.9 1.5-1.5L18.4 7l-4.6 4.4-1.5-1.5 1.9-1.9h-5a1 1 0 0 0-1 1v1.2H5v-1Z"/>' +
    '<path d="M19 13.8a4.2 4.2 0 0 1-4.2 4.2h-5l1.9 1.9-1.5 1.5L5.6 17l4.6-4.4 1.5 1.5-1.9 1.9h5a1 1 0 0 0 1-1v-1.2h3v1Z"/>',
  Heart:
    '<path d="M12 21.2S3.4 15.7 3.4 9.7A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.6 3.3c0 6-8.6 11.5-8.6 11.5Z"/>',
  Shuffle:
    '<path d="M3 6.4h3.3c1.5 0 2.6.8 3.4 2l3.6 5.2c.8 1.2 1.9 2 3.4 2H21" fill="none" stroke="#f5f8fc" stroke-width="2.4" stroke-linecap="round"/>' +
    '<path d="M3 17.6h3.3c1.5 0 2.6-.8 3.4-2l1-1.5" fill="none" stroke="#f5f8fc" stroke-width="2.4" stroke-linecap="round"/>' +
    '<path d="M14.2 8.4l1.1-1.6c.8-1.2 1.9-2 3.4-2H21" fill="none" stroke="#f5f8fc" stroke-width="2.4" stroke-linecap="round"/>' +
    '<path d="M18.2 2.6 22 6.4l-3.8 3.8-1.4-1.4 1.4-1.4-1.4-1.4 1.4-1.4Z" transform="translate(0,0)"/>' +
    '<path d="M18.2 12.2 22 16l-3.8 3.8-1.4-1.4 1.4-1.4-1.4-1.4 1.4-1.4Z"/>',
  TrendingUp:
    '<path d="M2.8 17.6 8.6 11.8l3.4 3.4L20 7.2" fill="none" stroke="#f5f8fc" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M14.4 5.8H21v6.6l-6.6-6.6Z"/>',
  BookOpen:
    '<path d="M12 5.6C10 4 7 3.6 3.8 4v14.2c3.2-.4 6.2 0 8.2 1.6 2-1.6 5-2 8.2-1.6V4c-3.2-.4-6.2 0-8.2 1.6Z"/>' +
    '<path d="M12 5.8v13.8" fill="none" stroke="#0b0c0e" stroke-width="1.2"/>',
  Medal:
    '<circle cx="12" cy="15.2" r="6.6"/>' +
    '<path d="M7.6 2h3.2l2.4 7h-3.2L7.6 2Z"/>' +
    '<path d="M16.4 2h-3.2l-2.4 7h3.2L16.4 2Z"/>' +
    '<circle cx="12" cy="15.2" r="2.6" fill="#0b0c0e"/>',
  Calendar:
    '<rect x="3" y="4.6" width="18" height="16.4" rx="2.6"/>' +
    '<rect x="3" y="4.6" width="18" height="4.4" rx="2.2" fill="#0b0c0e"/>' +
    '<path d="M7 1.8v4M17 1.8v4" fill="none" stroke="#f5f8fc" stroke-width="2.2" stroke-linecap="round"/>',
  CalendarRange:
    '<rect x="3" y="4.6" width="18" height="16.4" rx="2.6"/>' +
    '<rect x="3" y="4.6" width="18" height="4.4" rx="2.2" fill="#0b0c0e"/>' +
    '<path d="M6.6 12.4h4M13.4 12.4h4M6.6 16.4h4M13.4 16.4h4" fill="none" stroke="#0b0c0e" stroke-width="1.8" stroke-linecap="round"/>' +
    '<path d="M7 1.8v4M17 1.8v4" fill="none" stroke="#f5f8fc" stroke-width="2.2" stroke-linecap="round"/>',
  CalendarDays:
    '<rect x="3" y="4.6" width="18" height="16.4" rx="2.6"/>' +
    '<rect x="3" y="4.6" width="18" height="4.4" rx="2.2" fill="#0b0c0e"/>' +
    '<circle cx="7.4" cy="12.6" r="1.3" fill="#0b0c0e"/><circle cx="12" cy="12.6" r="1.3" fill="#0b0c0e"/><circle cx="16.6" cy="12.6" r="1.3" fill="#0b0c0e"/>' +
    '<circle cx="7.4" cy="16.8" r="1.3" fill="#0b0c0e"/><circle cx="12" cy="16.8" r="1.3" fill="#0b0c0e"/><circle cx="16.6" cy="16.8" r="1.3" fill="#0b0c0e"/>' +
    '<path d="M7 1.8v4M17 1.8v4" fill="none" stroke="#f5f8fc" stroke-width="2.2" stroke-linecap="round"/>',
  Mountain:
    '<path d="M2 20.4 9 7l4.4 7.6L16 10.2l6 10.2H2Z"/>' +
    '<path d="M6.6 13.4 9 8.8l2.4 4.6-2.4 1.6-2.4-1.6Z" fill="#0b0c0e" opacity=".2"/>',
  Utensils:
    '<path d="M5 2v6.2M8.4 2v6.2" fill="none" stroke="#f5f8fc" stroke-width="2" stroke-linecap="round"/>' +
    '<path d="M5 8.2v13.4h3.4V8.2" fill="none" stroke="#f5f8fc" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M16.4 2c1.9 3 1.9 6.2 1.9 9.4h-3.8c0-3.2 0-6.4 1.9-9.4Z"/>' +
    '<rect x="15.4" y="11.4" width="3.8" height="10.2" rx="1"/>',
  Beef:
    '<path d="M3.8 9.6c0-3.2 2.7-5.4 6.4-5.4 5.4 0 9.8 3 9.8 7.2s-3.4 7.4-8.6 7.4c-4.3 0-7.6-3-7.6-6.2 0-2 1.2-3.2 0-3Z"/>' +
    '<circle cx="9.4" cy="11.4" r="1.7" fill="#0b0c0e"/><circle cx="15" cy="14" r="1.2" fill="#0b0c0e"/>',
  Salad:
    '<path d="M2.8 12.4h18.4c0 5.2-4.1 8.4-9.2 8.4s-9.2-3.2-9.2-8.4Z"/>' +
    '<path d="M8.4 9.6C7 6.2 9.2 3.4 11.8 3.2c0 2.6-1.2 4.8-3.4 6.4Z"/>' +
    '<path d="M13.2 9.4c-.2-3.2 2.2-5.6 4.8-5.6 0 2.6-1.6 4.8-4.8 5.6Z"/>',
  Scale:
    '<rect x="3" y="3" width="18" height="18" rx="4.4"/>' +
    '<rect x="5.8" y="5.6" width="12.4" height="5.2" rx="1.6" fill="#0b0c0e"/>' +
    '<path d="M12 12.2v4.4" fill="none" stroke="#0b0c0e" stroke-width="1.9" stroke-linecap="round"/>' +
    '<circle cx="12" cy="18" r="2.3" fill="#0b0c0e"/>',
  Camera:
    '<path d="M3 8.2a2 2 0 0 1 2-2h2.8l1.6-2.2h5.2L16.2 6.2H19a2 2 0 0 1 2 2v9.6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8.2Z"/>' +
    '<circle cx="12" cy="12.8" r="4.4" fill="#0b0c0e"/>' +
    '<circle cx="12" cy="12.8" r="2.2"/>',
  Timer:
    '<circle cx="12" cy="13.4" r="8.6"/>' +
    '<path d="M12 8.6v5.2l3.4 2" fill="none" stroke="#0b0c0e" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M8.8 1.6h6.4" fill="none" stroke="#f5f8fc" stroke-width="2.4" stroke-linecap="round"/>',
  HeartPulse:
    '<path d="M12 21.2S3.4 15.7 3.4 9.7A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.6 3.3c0 6-8.6 11.5-8.6 11.5Z"/>' +
    '<path d="M3.6 12.4h4l1.5-3.2 3 6 1.5-3.1h6.2" fill="none" stroke="#0b0c0e" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  Route:
    '<circle cx="5.4" cy="18.6" r="3.1"/>' +
    '<circle cx="18.6" cy="5.4" r="3.1"/>' +
    '<path d="M8.4 16.4h6.4a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h4" fill="none" stroke="#f5f8fc" stroke-width="2.2" stroke-linecap="round"/>',
}
