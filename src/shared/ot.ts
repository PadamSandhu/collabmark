import { OpComponent } from './types';

export function isRetain(op: OpComponent): op is number {
  return typeof op === 'number' && op > 0;
}

export function isDelete(op: OpComponent): op is number {
  return typeof op === 'number' && op < 0;
}

export function isInsert(op: OpComponent): op is string {
  return typeof op === 'string';
}

export class TextOperation {
  readonly ops: OpComponent[] = [];
  baseLength = 0;
  targetLength = 0;

  retain(n: number): this {
    if (!Number.isInteger(n) || n < 0) {
      throw new Error(`Invalid retain length: ${n}`);
    }
    if (n === 0) {
      return this;
    }
    this.baseLength += n;
    this.targetLength += n;
    const lastIdx = this.ops.length - 1;
    if (lastIdx >= 0 && isRetain(this.ops[lastIdx])) {
      this.ops[lastIdx] = (this.ops[lastIdx] as number) + n;
    } else {
      this.ops.push(n);
    }
    return this;
  }

  insert(str: string): this {
    if (typeof str !== 'string') {
      throw new Error('Insert payload must be a string');
    }
    if (str.length === 0) {
      return this;
    }
    this.targetLength += str.length;
    const lastIdx = this.ops.length - 1;
    if (lastIdx >= 0 && isInsert(this.ops[lastIdx])) {
      this.ops[lastIdx] = (this.ops[lastIdx] as string) + str;
    } else {
      this.ops.push(str);
    }
    return this;
  }

  delete(n: number): this {
    if (!Number.isInteger(n) || n < 0) {
      throw new Error(`Invalid delete length: ${n}`);
    }
    if (n === 0) {
      return this;
    }
    this.baseLength += n;
    const len = this.ops.length;
    if (len >= 1 && isInsert(this.ops[len - 1])) {
      // Keep canonical delete-before-insert ordering at the same cursor offset.
      this.ops.push(-n);
      return this;
    }
    if (len >= 1 && isDelete(this.ops[len - 1])) {
      this.ops[len - 1] = (this.ops[len - 1] as number) - n;
    } else {
      this.ops.push(-n);
    }
    return this;
  }

  isNoop(): boolean {
    if (this.ops.length === 0) {
      return true;
    }
    return this.ops.length === 1 && isRetain(this.ops[0]);
  }

  equals(other: TextOperation): boolean {
    if (
      this.baseLength !== other.baseLength ||
      this.targetLength !== other.targetLength ||
      this.ops.length !== other.ops.length
    ) {
      return false;
    }
    for (let i = 0; i < this.ops.length; i++) {
      if (this.ops[i] !== other.ops[i]) {
        return false;
      }
    }
    return true;
  }

  apply(doc: string): string {
    if (doc.length !== this.baseLength) {
      throw new Error(
        `Base length mismatch: expected ${this.baseLength}, got ${doc.length}`
      );
    }
    const parts: string[] = [];
    let index = 0;
    for (const op of this.ops) {
      if (isRetain(op)) {
        if (index + op > doc.length) {
          throw new Error('Retain exceeds document length');
        }
        parts.push(doc.slice(index, index + op));
        index += op;
      } else if (isInsert(op)) {
        parts.push(op);
      } else if (isDelete(op)) {
        const del = -op;
        if (index + del > doc.length) {
          throw new Error('Delete exceeds document length');
        }
        index += del;
      }
    }
    if (index !== doc.length) {
      throw new Error('Operation did not consume full base document');
    }
    return parts.join('');
  }

  invert(doc: string): TextOperation {
    if (doc.length !== this.baseLength) {
      throw new Error(
        `Cannot invert operation: expected base length ${this.baseLength}, got ${doc.length}`
      );
    }
    const inverse = new TextOperation();
    let index = 0;
    for (const op of this.ops) {
      if (isRetain(op)) {
        inverse.retain(op);
        index += op;
      } else if (isInsert(op)) {
        inverse.delete(op.length);
      } else if (isDelete(op)) {
        const del = -op;
        inverse.insert(doc.slice(index, index + del));
        index += del;
      }
    }
    return inverse;
  }

  toJSON(): OpComponent[] {
    return this.ops.slice();
  }

  static fromJSON(raw: OpComponent[]): TextOperation {
    if (!Array.isArray(raw)) {
      throw new Error('Operation JSON must be an array');
    }
    const op = new TextOperation();
    for (const item of raw) {
      if (typeof item === 'number') {
        if (!Number.isInteger(item) || item === 0) {
          throw new Error(`Invalid numeric op component: ${item}`);
        }
        if (item > 0) {
          op.retain(item);
        } else {
          op.delete(-item);
        }
      } else if (typeof item === 'string') {
        if (item.length === 0) {
          throw new Error('Empty string op component is invalid');
        }
        op.insert(item);
      } else {
        throw new Error(`Unsupported op component type: ${typeof item}`);
      }
    }
    return op;
  }

}
