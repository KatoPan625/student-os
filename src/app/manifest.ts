import type { MetadataRoute } from 'next';

/** Lets the app be added to the home screen, which iPhone and iPad require before a site may send reminders. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Student OS', short_name: 'Student OS', lang: 'vi', start_url: '/dashboard', display: 'standalone',
    background_color: '#ffffff', theme_color: '#ffffff',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
