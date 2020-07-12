import { suite } from 'uvu';
import * as assert from 'uvu/assert';
import { TextOperation } from '../src/shared/ot';
import { clampCursor, selectionLabel, transformCursor, transformIndex } from '../src/shared/cursor';

const otSuite = suite('ot');

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function randomOp(doc: string, rand: () => number): TextOperation {
  const op = new TextOperation();
  let pos = 0;
  const words = ['alpha', 'beta', 'cache', 'shard', 'token', '\n', ' ', 'v2'];

  while (pos < doc.length) {
    const roll = rand();
    const remaining = doc.length - pos;
    if (roll < 0.45) {
      const len = 1 + Math.floor(rand() * Math.min(5, remaining));
      op.retain(len);
      pos += len;
    } else if (roll < 0.72) {
      const len = 1 + Math.floor(rand() * Math.min(4, remaining));
      op.delete(len);
      pos += len;
    } else {
      const word = words[Math.floor(rand() * words.length)];
      op.insert(word);
    }
  }

  if (rand() < 0.4) {
    op.insert(words[Math.floor(rand() * words.length)]);
  }
  return op;
}

otSuite('normalizes adjacent components and orders delete before insert', () => {
  const op = new TextOperation()
    .retain(0)
    .retain(2)
    .retain(3)
    .insert('ab')
    .insert('cd')
    .delete(2)
    .delete(1)
    .insert('ef')
    .retain(1);

  assert.equal(op.toJSON(), [5, -3, 'abcdef', 1]);
  assert.is(op.baseLength, 9);
  assert.is(op.targetLength, 12);
});

otSuite('apply and invert round-trip accurately', () => {
  const base = 'protocol draft v1';
  const op = new TextOperation()
    .retain(9)
    .delete(5)
    .insert('rfc')
    .retain(3);

  const next = op.apply(base);
  assert.is(next, 'protocol rfc v1');

  const inv = op.invert(base);
  assert.is(inv.apply(next), base);
});

otSuite('compose collapses sequential operations cleanly', () => {
  const doc = 'service mesh auth';
  const op1 = new TextOperation().retain(8).delete(4).insert('gateway').retain(5);
  const op2 = new TextOperation().retain(15).delete(5).insert(' policy');

  const composed = TextOperation.compose(op1, op2);
  assert.is(composed.apply(doc), op2.apply(op1.apply(doc)));
  assert.is(composed.apply(doc), 'service gateway policy');
});

otSuite.run();
