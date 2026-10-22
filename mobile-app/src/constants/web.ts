/**
 * Public web origin for pages the app links out to (Terms, Privacy Policy,
 * About). These live on the website, not in the app; linking to in-app routes
 * for them (/settings/terms, /settings/about) produced "Unmatched route".
 */
export const WEB_BASE = process.env.EXPO_PUBLIC_WEB_URL || "https://fynvita.com";

export const WEB_LINKS = {
  terms: `${WEB_BASE}/terms`,
  privacyPolicy: `${WEB_BASE}/privacy-policy`,
  about: `${WEB_BASE}/about`,
} as const;
