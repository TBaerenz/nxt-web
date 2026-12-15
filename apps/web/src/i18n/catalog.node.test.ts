import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  COMPLETE_PALETTE,
  createBlock,
  createSensorBlock,
  labelOf,
  PALETTE,
  plugsOf,
  type Block,
  type BlockKind,
  type SensorSource,
} from '@nxt/blocks';
import { CHALLENGES, SCENARIOS } from '@nxt/sim';
import { describe, expect, it } from 'vitest';
import { catalogs, fill, setLanguage, translateMessage } from '../lib/i18n';

const SRC = join(import.meta.dirname, '..');
// Documentation stays in English for now.
const SKIP =
  /(\.test\.tsx?$|^i18n\/(nl|de)\.ts$|^guide\/(content|blocks)\.ts$|^tutorials\/content\.ts$)/;

function files(dir: string, base = ''): string[] {
  return readdirSync(dir).flatMap((name) => {
    const rel = base ? `${base}/${name}` : name;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, rel);
    return /\.tsx?$/.test(name) && !SKIP.test(rel) ? [rel] : [];
  });
}

const unescape = (s: string) =>
  s.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));

/** Every text the app passes to t(), tx() or mark() as a literal. */
export function sourceKeys(): Map<string, string> {
  const keys = new Map<string, string>();
  const re = /\b(?:t|tx|mark)\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/gs;
  for (const rel of files(SRC)) {
    const src = readFileSync(join(SRC, rel), 'utf8');
    for (const m of src.matchAll(re)) {
      if (m[1] === '`' && m[2]!.includes('${'))
        throw new Error(`${rel}: t(\`…\${…}\`) cannot be translated`);
      keys.set(unescape(m[2]!), rel);
    }
  }
  return keys;
}

const KINDS: BlockKind[] = [
  'move',
  'motor',
  'sound',
  'display',
  'wait',
  'loop',
  'switch',
  'stop',
  'resetRotation',
  'resetTimer',
  'colorLamp',
  'file',
  'constant',
  'sendMessage',
  'receiveMessage',
  'variable',
  'myBlock',
  'math',
  'compare',
  'logic',
  'range',
  'random',
  'numberToText',
  'text',
];
const SENSORS: SensorSource[] = [
  'touch',
  'light',
  'sound',
  'ultrasonic',
  'color',
  'rotation',
  'timer',
  'button',
];

/** Texts the app shows from the core packages: block names, palette, plugs, mats. */
export function coreKeys(): Set<string> {
  const keys = new Set<string>();
  for (const e of Object.values(PALETTE)) {
    keys.add(e.label);
    keys.add(e.help);
  }
  for (const c of COMPLETE_PALETTE) keys.add(c.label);
  const blocks: Block[] = [
    ...KINDS.map((k) => createBlock(k)),
    ...SENSORS.map((s) => createSensorBlock(s)),
    {
      ...createBlock('loop'),
      showCounter: true,
      control: { type: 'sensor', condition: { source: 'logic' } },
    } as Block,
    { ...createBlock('switch'), condition: { source: 'logic' } } as Block,
    { ...createBlock('file'), action: 'write' } as Block,
  ];
  const colorLight = createSensorBlock('color');
  if (colorLight.kind === 'sensor' && colorLight.condition.source === 'color')
    blocks.push({ ...colorLight, condition: { ...colorLight.condition, mode: 'light' } });
  for (const b of blocks) {
    if (b.kind !== 'myBlockParam') keys.add(labelOf(b));
    for (const p of plugsOf(b)) keys.add(p.label);
  }
  for (const s of SCENARIOS) {
    keys.add(s.name);
    keys.add(s.description);
  }
  for (const c of CHALLENGES) {
    keys.add(c.name);
    keys.add(c.description);
  }
  return keys;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('interface translations', () => {
  const source = sourceKeys();
  const all = new Set([...source.keys(), ...coreKeys()]);

  for (const [lang, catalog] of Object.entries(catalogs)) {
    it(`${lang} has every text`, () => {
      const missing = [...all].filter((k) => !(k in catalog));
      expect(missing).toEqual([]);
    });

    it(`${lang} keeps every {placeholder}`, () => {
      const wrong = Object.entries(catalog).filter(
        ([en, tr]) => placeholders(en).join() !== placeholders(tr).join(),
      );
      expect(wrong).toEqual([]);
    });

    it(`${lang} has no texts the app no longer uses`, () => {
      expect(Object.keys(catalog).filter((k) => !all.has(k))).toEqual([]);
    });
  }

  it('fills placeholders and translates core messages', () => {
    expect(fill('Motor {port} at {power}%', { port: 'A', power: 50 })).toBe('Motor A at 50%');
    setLanguage('nl');
    try {
      expect(translateMessage('Variable "Speed" does not exist.')).toContain('Speed');
      expect(translateMessage('Variable "Speed" does not exist.')).not.toBe(
        'Variable "Speed" does not exist.',
      );
      expect(translateMessage('something unknown')).toBe('something unknown');
      // Values keep the user's names; inner messages are translated.
      expect(translateMessage('Variable "Speed" does not exist.')).toBe(
        'Variabele "Speed" bestaat niet.',
      );
      expect(translateMessage('Changed 3 blocks')).toBe('3 blokken gewijzigd');
    } finally {
      setLanguage('en');
    }
    setLanguage('de');
    try {
      expect(translateMessage('This block never runs: the loop before it repeats forever.')).toBe(
        'Dieser Block läuft nie: Die Schleife davor wiederholt sich endlos.',
      );
      expect(
        translateMessage(
          "Port 1 is already used as a touch sensor; it can't also be a light sensor (floodlight on).",
        ),
      ).toBe(
        'Anschluss 1 wird bereits als Berührungssensor verwendet; er kann nicht gleichzeitig ein Lichtsensor (Lampe an) sein.',
      );
      expect(translateMessage("A yes/no plug can't connect to a number plug.")).toBe(
        'Ein Ja/Nein-Anschluss kann nicht mit einem Zahl-Anschluss verbunden werden.',
      );
      expect(translateMessage('Motor A is used on 2 beams at once; they will fight over it.')).toBe(
        'Motor A wird auf 2 Balken gleichzeitig verwendet; sie kämpfen um ihn.',
      );
    } finally {
      setLanguage('en');
    }
  });
});

// Writes the texts to translate (with the file they come from) when asked to.
if (process.env['I18N_DUMP']) {
  const { writeFileSync } = await import('node:fs');
  const src = sourceKeys();
  const rows = [...src].map(([k, f]) => ({ key: k, file: f }));
  for (const k of coreKeys()) if (!src.has(k)) rows.push({ key: k, file: 'core' });
  writeFileSync(process.env['I18N_DUMP'], JSON.stringify(rows, null, 1));
}
