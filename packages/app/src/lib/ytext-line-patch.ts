import { diffLines } from 'diff';
import type * as Y from 'yjs';

export function patchYTextByLines(ytext: Y.Text, next: string, origin?: unknown): void {
  const current = ytext.toString();
  if (current === next) return;
  const apply = () => {
    let index = 0;
    for (const change of diffLines(current, next)) {
      if (change.removed) {
        ytext.delete(index, change.value.length);
      } else if (change.added) {
        ytext.insert(index, change.value);
        index += change.value.length;
      } else {
        index += change.value.length;
      }
    }
  };
  const doc = ytext.doc;
  if (doc) doc.transact(apply, origin);
  else apply();
}
