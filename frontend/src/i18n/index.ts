import type { Locale, TranslationSchema } from './types';
import { en } from './locales/en';
import { th } from './locales/th';
import { lo } from './locales/lo';
import { vi } from './locales/vi';

export const translations: Record<Locale, TranslationSchema> = { en, th, lo, vi };
export { LOCALES } from './types';
export type { Locale, TranslationSchema } from './types';
