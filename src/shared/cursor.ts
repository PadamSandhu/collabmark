import { CursorRange } from './types';
import { TextOperation, isDelete, isInsert, isRetain } from './ot';

export function transformIndex(
  index: number,
  op: TextOperation,
  isOwnOp = false
): number {
  let cursor = Math.max(0, index);
  let pos = 0;
  for (const component of op.ops) {
    if (isRetain(component)) {
      pos += component;
    } else if (isInsert(component)) {
      if (pos < cursor || (pos === cursor && isOwnOp)) {
        cursor += component.length;
      }
      pos += component.length;
    } else if (isDelete(component)) {
      const del = -component;
      if (pos < cursor) {
        cursor -= Math.min(del, cursor - pos);
      }
    }
  }
  return Math.max(0, Math.min(cursor, op.targetLength));
}

export function transformCursor(
  cursor: CursorRange | null,
  op: TextOperation,
  isOwnOp = false
): CursorRange | null {
  if (!cursor) {
    return null;
  }
  return {
    anchor: transformIndex(cursor.anchor, op, isOwnOp),
    head: transformIndex(cursor.head, op, isOwnOp),
  };
}

export function clampCursor(
  cursor: CursorRange | null,
  docLength: number
): CursorRange | null {
  if (!cursor) {
    return null;
  }
  const max = Math.max(0, docLength);
  return {
    anchor: Math.max(0, Math.min(cursor.anchor, max)),
    head: Math.max(0, Math.min(cursor.head, max)),
  };
}

export function offsetToLineColumn(
  doc: string,
  offset: number
): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, doc.length));
  let line = 1;
  let lastBreak = -1;
  for (let i = 0; i < clamped; i++) {
    if (doc.charCodeAt(i) === 10) {
      line++;
      lastBreak = i;
    }
  }
  return {
    line,
    column: clamped - lastBreak,
  };
}

export function selectionLabel(doc: string, cursor: CursorRange | null): string {
  if (!cursor) {
    return 'idle';
  }
  const headPos = offsetToLineColumn(doc, cursor.head);
  if (cursor.anchor === cursor.head) {
    return `Ln ${headPos.line}, Col ${headPos.column}`;
  }
  const span = Math.abs(cursor.head - cursor.anchor);
  return `Ln ${headPos.line}, Col ${headPos.column} (${span} sel)`;
}
