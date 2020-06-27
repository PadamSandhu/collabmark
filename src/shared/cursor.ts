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

