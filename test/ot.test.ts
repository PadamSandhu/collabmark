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

otSuite('transform converges on overlapping inserts and deletes', () => {
  const doc = 'rate limiter spec';
  const opA = new TextOperation().retain(5).insert('token ').retain(12);
  const opB = new TextOperation().retain(5).delete(7).insert('quota').retain(5);

  const [aPrime, bPrime] = TextOperation.transform(opA, opB);
  const fromA = bPrime.apply(opA.apply(doc));
  const fromB = aPrime.apply(opB.apply(doc));

  assert.is(fromA, fromB);
  assert.is(fromA, 'rate token quota spec');
  assert.ok(TextOperation.compose(opA, bPrime).equals(TextOperation.compose(opB, aPrime)));
});

otSuite('randomized fuzzer satisfies OT diamond property across 250 pairs', () => {
  const rand = createRng(90210);
  const seeds = [
    '',
    'rfc-014',
    'distributed consensus ledger\nsection 1\n',
    'throughput=12000 req/s; p99=18ms; quorum=3',
  ];

  for (let i = 0; i < 250; i++) {
    const base = seeds[i % seeds.length];
    const opA = randomOp(base, rand);
    const opB = randomOp(base, rand);

    const [aPrime, bPrime] = TextOperation.transform(opA, opB);
    const docA = opA.apply(base);
    const docB = opB.apply(base);
    const finalA = bPrime.apply(docA);
    const finalB = aPrime.apply(docB);

    assert.is(finalA, finalB, `Convergence failed at iteration ${i}`);
    assert.ok(
      TextOperation.compose(opA, bPrime).equals(TextOperation.compose(opB, aPrime)),
      `Composition diamond failed at iteration ${i}`
    );
  }
});

otSuite('diffToOperation builds minimal valid operations', () => {
  const cases: Array<[string, string]> = [
    ['', 'hello world'],
    ['hello world', ''],
    ['abcdef', 'abXYZef'],
    ['same text', 'same text'],
    ['prefix_mid_suffix', 'prefix_updated_suffix'],
  ];

  for (const [prev, next] of cases) {
    const op = TextOperation.diffToOperation(prev, next);
    assert.is(op.apply(prev), next);
  }
});

otSuite('transforms cursor offsets and selections across remote edits', () => {
  const doc = 'hello world';
  const insertBefore = new TextOperation().retain(2).insert('XX').retain(9);
  assert.is(transformIndex(6, insertBefore, false), 8);
  assert.is(transformIndex(2, insertBefore, false), 2);
  assert.is(transformIndex(2, insertBefore, true), 4);

  const deleteOverlap = new TextOperation().retain(3).delete(4).retain(4);
  const transformed = transformCursor({ anchor: 4, head: 9 }, deleteOverlap, false);
  assert.equal(transformed, { anchor: 3, head: 5 });

  assert.equal(clampCursor({ anchor: -3, head: 99 }, 10), { anchor: 0, head: 10 });
  assert.is(selectionLabel('line1\nline2', { anchor: 6, head: 9 }), 'Ln 2, Col 4 (3 sel)');
});

otSuite('validates malformed operations and detects noops', () => {
  const noop = new TextOperation().retain(4);
  assert.ok(noop.isNoop());
  assert.ok(new TextOperation().isNoop());

  assert.throws(() => noop.apply('ab'), /Base length mismatch/);
  assert.throws(() => TextOperation.fromJSON([0]), /Invalid numeric/);
  assert.throws(() => TextOperation.fromJSON(['']), /Empty string/);
});

otSuite.run();
