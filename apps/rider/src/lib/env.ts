// Written out in full so Expo can inline it at build time.
const raw = process.env.EXPO_PUBLIC_API_URL;

/** Undefined when apps/rider/.env is missing; the login screen says so. */
export const API_URL: string | undefined = raw ? raw.replace(/\/+$/, '') : undefined;
