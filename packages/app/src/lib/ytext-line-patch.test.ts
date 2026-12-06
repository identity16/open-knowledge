import { describe, expect, test } from 'vitest';
import * as Y from 'yjs';
import { patchYTextByLines } from './ytext-line-patch.ts';

type Element = { id: string; type: string; x: number; y: number; version: number; fileId?: string };
type Scene = {
  type: 'excalidraw';
  version: 2;
  source: string;
  elements: Element[];
  appState: { viewBackgroundColor: string; gridSize: number };
  files: Record<string, { id: string; dataURL: string; mimeType: string }>;
};

function serialize(scene: Scene): string {
  return JSON.stringify(scene, null, 2);
}

function baseScene(): Scene {
  return {
    type: 'excalidraw',
    version: 2,
    source: 'test',
    elements: [0, 1, 2, 3].map((n) => ({
      id: `e${n}`,
      type: 'rectangle',
      x: n * 100,
      y: 0,
      version: 1,
    })),
    appState: { viewBackgroundColor: '#ffffff', gridSize: 20 },
    files: {},
  };
}

function syncedPair(initial: string): { a: Y.Doc; b: Y.Doc } {
  const a = new Y.Doc();
  a.getText('source').insert(0, initial);
  const b = new Y.Doc();
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  return { a, b };
}

function exchange(a: Y.Doc, b: Y.Doc): void {
  const fromA = Y.encodeStateAsUpdate(a, Y.encodeStateVector(b));
  const fromB = Y.encodeStateAsUpdate(b, Y.encodeStateVector(a));
  Y.applyUpdate(b, fromA);
  Y.applyUpdate(a, fromB);
}

function concurrentWrites(base: Scene, editA: (s: Scene) => void, editB: (s: Scene) => void) {
  const { a, b } = syncedPair(serialize(base));
  const sceneA = structuredClone(base);
  editA(sceneA);
  const sceneB = structuredClone(base);
  editB(sceneB);
  patchYTextByLines(a.getText('source'), serialize(sceneA));
  patchYTextByLines(b.getText('source'), serialize(sceneB));
  exchange(a, b);
  const merged = a.getText('source').toString();
  expect(b.getText('source').toString()).toBe(merged);
  return merged;
}

describe('patchYTextByLines', () => {
  test('identical text fires no event', () => {
    const doc = new Y.Doc();
    const ytext = doc.getText('source');
    ytext.insert(0, 'a\nb\n');
    let events = 0;
    ytext.observe(() => {
      events += 1;
    });
    patchYTextByLines(ytext, 'a\nb\n');
    expect(events).toBe(0);
  });

  test.each([
    ['', 'a\nb'],
    ['a\nb', ''],
    ['a\nb\nc', 'a\nX\nc\nd'],
    ['a\nb\nc\n', 'b\nc'],
    ['one line', 'another line'],
  ])('rewrites %j into %j', (from, to) => {
    const doc = new Y.Doc();
    const ytext = doc.getText('source');
    ytext.insert(0, from);
    patchYTextByLines(ytext, to);
    expect(ytext.toString()).toBe(to);
  });

  test('applies every hunk in one transaction', () => {
    const doc = new Y.Doc();
    const ytext = doc.getText('source');
    ytext.insert(0, 'a\nb\nc\nd\ne\n');
    let transactions = 0;
    doc.on('afterTransaction', () => {
      transactions += 1;
    });
    patchYTextByLines(ytext, 'A\nb\nC\nd\nE\n');
    expect(ytext.toString()).toBe('A\nb\nC\nd\nE\n');
    expect(transactions).toBe(1);
  });

  test('adding an image while another writer changes the background keeps valid JSON and both edits', () => {
    const merged = concurrentWrites(
      baseScene(),
      (s) => {
        s.elements.push({ id: 'img', type: 'image', x: 0, y: 500, version: 1, fileId: 'f1' });
        s.files.f1 = {
          id: 'f1',
          dataURL: `data:image/png;base64,${'A'.repeat(4000)}`,
          mimeType: 'image/png',
        };
      },
      (s) => {
        s.appState.viewBackgroundColor = '#fff0f0';
      },
    );
    const scene = JSON.parse(merged) as Scene;
    expect(scene.elements.map((e) => e.id)).toEqual(['e0', 'e1', 'e2', 'e3', 'img']);
    expect(Object.keys(scene.files)).toEqual(['f1']);
    expect(scene.appState.viewBackgroundColor).toBe('#fff0f0');
  });

  test('moving the outer elements while another writer moves the one between them keeps all three moves', () => {
    const merged = concurrentWrites(
      baseScene(),
      (s) => {
        for (const e of [s.elements[0], s.elements[2]]) {
          e.x += 7;
          e.version += 1;
        }
      },
      (s) => {
        const e = s.elements[1];
        e.y += 9;
        e.version += 1;
      },
    );
    const scene = JSON.parse(merged) as Scene;
    expect(scene.elements.map((e) => [e.id, e.x, e.y, e.version])).toEqual([
      ['e0', 7, 0, 2],
      ['e1', 100, 9, 2],
      ['e2', 207, 0, 2],
      ['e3', 300, 0, 1],
    ]);
  });
});
