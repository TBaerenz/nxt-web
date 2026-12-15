/**
 * Interface languages: English (the source), Dutch and German.
 *
 * Texts are written in English in the code and wrapped in `t()`; the English text is the
 * key into the Dutch and German catalogs (i18n/nl.ts, i18n/de.ts). Anything missing falls
 * back to English. `{name}` placeholders are filled in from `values`.
 *
 * Texts defined outside a component (in lists or tables) are marked with `mark()` so the
 * catalog test finds them, and translated with `t()` where they are shown.
 */
import { labelOf, type Block } from '@nxt/blocks';
import { createElement, Fragment, useSyncExternalStore, type ReactNode } from 'react';
import { DE } from '../i18n/de';
import { NL } from '../i18n/nl';

export type Language = 'en' | 'nl' | 'de';
export type LanguageChoice = Language | 'system';

export const LANGUAGES: readonly { code: Language; name: string; flag: string }[] = [
  { code: 'en', name: 'English', flag: 'flags/gb' },
  { code: 'nl', name: 'Nederlands', flag: 'flags/nl' },
  { code: 'de', name: 'Deutsch', flag: 'flags/de' },
];

const CATALOGS: Record<Exclude<Language, 'en'>, Readonly<Record<string, string>>> = {
  nl: NL,
  de: DE,
};

const KEY = 'nxt-web-studio:language';

/** The language the browser asks for, if we have it; otherwise English. */
export function systemLanguage(
  languages: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages,
): Language {
  for (const tag of languages) {
    const code = tag.toLowerCase().split('-')[0];
    if (code === 'nl' || code === 'de' || code === 'en') return code;
  }
  return 'en';
}

function storedChoice(): LanguageChoice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'en' || v === 'nl' || v === 'de' || v === 'system') return v;
  } catch {
    // A preference only.
  }
  return 'system';
}

let choice: LanguageChoice = storedChoice();
let current: Language = choice === 'system' ? systemLanguage() : choice;
const listeners = new Set<() => void>();

function apply(): void {
  current = choice === 'system' ? systemLanguage() : choice;
  if (typeof document !== 'undefined') document.documentElement.lang = current;
  for (const l of listeners) l();
}
if (typeof document !== 'undefined') document.documentElement.lang = current;

/** The language in use. */
export function language(): Language {
  return current;
}

/** What the user chose ("system" follows the browser). */
export function languageChoice(): LanguageChoice {
  return choice;
}

/** Changes the interface language and remembers it. */
export function setLanguage(next: LanguageChoice): void {
  choice = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // A preference only.
  }
  apply();
}

/** Re-renders the caller when the language changes; returns the language in use. */
export function useLanguage(): Language {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => current,
  );
}

/** Fills `{name}` placeholders. */
export type Values = Record<string, string | number | null | undefined>;

export function fill(text: string, values?: Values): string {
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k] ?? '') : m));
}

/** The text in the current language. */
export function t(text: string, values?: Values): string {
  const translated = current === 'en' ? text : (CATALOGS[current][text] ?? text);
  return fill(translated, values);
}

const patterns = new Map<Language, { re: RegExp; names: string[]; key: string }[]>();

/** Catalog keys with `{placeholders}`, as patterns that match the English message. */
function patternsFor(lang: Exclude<Language, 'en'>) {
  let list = patterns.get(lang);
  if (!list) {
    list = Object.keys(CATALOGS[lang])
      .filter((k) => /\{\w+\}/.test(k))
      .sort((a, b) => {
        const staticDiff = b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length;
        return staticDiff !== 0 ? staticDiff : b.length - a.length;
      })
      .map((key) => {
        const names: string[] = [];
        const source = key
          .split(/(\{\w+\})/)
          .map((part) => {
            const m = /^\{(\w+)\}$/.exec(part);
            if (!m) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            names.push(m[1]!);
            return '(.+?)';
          })
          .join('');
        return { re: new RegExp(`^${source}$`, 's'), names, key };
      });
    patterns.set(lang, list);
  }
  return list;
}

const TRANSLATABLE_PLACEHOLDERS = new Set([
  'existing',
  'kind',
  'note',
  'what',
  'label',
  'fromType',
  'toType',
  'message',
]);

/**
 * Translates a finished English message from code that doesn't use `t()` itself (the
 * program checker, .rbt import notes, block names): an exact catalog match, or a
 * catalog key with `{placeholders}` that matches it, with the values carried over.
 */
function translateInner(message: string, depth: number, allowExact: boolean): string {
  if (current === 'en') return message;
  const catalog = CATALOGS[current];
  // Inside another message, user names ("Speed", "Light") must stay verbatim; only known
  // phrase/type placeholders or nested pattern messages are translated.
  const exact = depth === 0 || allowExact ? catalog[message] : undefined;
  if (exact !== undefined) return exact;
  for (const p of patternsFor(current)) {
    const m = p.re.exec(message);
    if (m)
      return fill(
        catalog[p.key]!,
        // A part that varies can be a message too ("Changed {what}": "3 blocks").
        Object.fromEntries(
          p.names.map((n, i) => [
            n,
            depth < 1
              ? translateInner(m[i + 1]!, depth + 1, TRANSLATABLE_PLACEHOLDERS.has(n))
              : m[i + 1],
          ]),
        ),
      );
  }
  return message;
}

export function translateMessage(message: string, depth = 0): string {
  return translateInner(message, depth, true);
}

/**
 * A sentence with elements in it (code, bold words, links): the whole sentence is
 * translated, and each `{name}` placeholder is replaced by `parts[name]`.
 */
export function tx(text: string, parts: Record<string, ReactNode>): ReactNode {
  const translated = current === 'en' ? text : (CATALOGS[current][text] ?? text);
  return translated.split(/(\{\w+\})/).map((piece, i) => {
    const m = /^\{(\w+)\}$/.exec(piece);
    return createElement(Fragment, { key: i }, m && m[1]! in parts ? parts[m[1]!] : piece);
  });
}

/** Marks a text for translation where it is defined; translate it with `t()` where shown. */
export function mark<T extends string>(text: T): T {
  return text;
}

/** A block's name in the current language ("Move", "Input Speed"…). */
export function blockName(block: Block): string {
  if (block.kind === 'myBlockParam')
    return block.direction === 'in'
      ? t('Input {name}', { name: block.name })
      : t('Output {name}', { name: block.name });
  return t(labelOf(block));
}

/** For tests: the catalogs. */
export const catalogs = CATALOGS;
