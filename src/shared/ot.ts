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
      const trailingInsert = this.ops[len - 1] as string;
      if (len >= 2 && isDelete(this.ops[len - 2])) {
        this.ops[len - 2] = (this.ops[len - 2] as number) - n;
      } else {
        this.ops[len - 1] = -n;
        this.ops.push(trailingInsert);
      }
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

  static compose(opA: TextOperation, opB: TextOperation): TextOperation {
    if (opA.targetLength !== opB.baseLength) {
      throw new Error(
        `Compose length mismatch: opA.targetLength=${opA.targetLength}, opB.baseLength=${opB.baseLength}`
      );
    }
    const result = new TextOperation();
    const opsA = opA.ops;
    const opsB = opB.ops;
    let iA = 0;
    let iB = 0;
    let curA: OpComponent | undefined = opsA[iA++];
    let curB: OpComponent | undefined = opsB[iB++];

    while (curA !== undefined || curB !== undefined) {
      if (curA !== undefined && isDelete(curA)) {
        result.delete(-curA);
        curA = opsA[iA++];
        continue;
      }
      if (curB !== undefined && isInsert(curB)) {
        result.insert(curB);
        curB = opsB[iB++];
        continue;
      }
      if (curA === undefined || curB === undefined) {
        throw new Error('Compose exhausted one operation unexpectedly');
      }

      if (isRetain(curA) && isRetain(curB)) {
        const minLen = Math.min(curA, curB);
        result.retain(minLen);
        curA = curA > minLen ? curA - minLen : opsA[iA++];
        curB = curB > minLen ? curB - minLen : opsB[iB++];
      } else if (isInsert(curA) && isDelete(curB)) {
        const delB: number = -curB;
        const minLen = Math.min(curA.length, delB);
        curA = curA.length > minLen ? curA.slice(minLen) : opsA[iA++];
        curB = delB > minLen ? -(delB - minLen) : opsB[iB++];
      } else if (isInsert(curA) && isRetain(curB)) {
        const minLen = Math.min(curA.length, curB);
        result.insert(curA.slice(0, minLen));
        curA = curA.length > minLen ? curA.slice(minLen) : opsA[iA++];
        curB = curB > minLen ? curB - minLen : opsB[iB++];
      } else if (isRetain(curA) && isDelete(curB)) {
        const delB: number = -curB;
        const minLen = Math.min(curA, delB);
        result.delete(minLen);
        curA = curA > minLen ? curA - minLen : opsA[iA++];
        curB = delB > minLen ? -(delB - minLen) : opsB[iB++];
      } else {
        throw new Error('Unreachable compose state');
      }
    }

    return result;
  }

  static transform(
    opA: TextOperation,
    opB: TextOperation
  ): [TextOperation, TextOperation] {
    if (opA.baseLength !== opB.baseLength) {
      throw new Error(
        `Transform base length mismatch: opA=${opA.baseLength}, opB=${opB.baseLength}`
      );
    }
    const primeA = new TextOperation();
    const primeB = new TextOperation();
    const opsA = opA.ops;
    const opsB = opB.ops;
    let iA = 0;
    let iB = 0;
    let curA: OpComponent | undefined = opsA[iA++];
    let curB: OpComponent | undefined = opsB[iB++];

    while (curA !== undefined || curB !== undefined) {
      if (curA !== undefined && isInsert(curA)) {
        primeA.insert(curA);
        primeB.retain(curA.length);
        curA = opsA[iA++];
        continue;
      }
      if (curB !== undefined && isInsert(curB)) {
        primeA.retain(curB.length);
        primeB.insert(curB);
        curB = opsB[iB++];
        continue;
      }
      if (curA === undefined || curB === undefined) {
        throw new Error('Transform exhausted one operation unexpectedly');
      }

      if (isRetain(curA) && isRetain(curB)) {
        const minLen = Math.min(curA, curB);
        primeA.retain(minLen);
        primeB.retain(minLen);
        curA = curA > minLen ? curA - minLen : opsA[iA++];
        curB = curB > minLen ? curB - minLen : opsB[iB++];
      } else if (isDelete(curA) && isDelete(curB)) {
        const delA: number = -curA;
        const delB: number = -curB;
        const minLen = Math.min(delA, delB);
        curA = delA > minLen ? -(delA - minLen) : opsA[iA++];
        curB = delB > minLen ? -(delB - minLen) : opsB[iB++];
      } else if (isDelete(curA) && isRetain(curB)) {
        const delA: number = -curA;
        const minLen = Math.min(delA, curB);
        primeA.delete(minLen);
        curA = delA > minLen ? -(delA - minLen) : opsA[iA++];
        curB = curB > minLen ? curB - minLen : opsB[iB++];
      } else if (isRetain(curA) && isDelete(curB)) {
        const delB: number = -curB;
        const minLen = Math.min(curA, delB);
        primeB.delete(minLen);
        curA = curA > minLen ? curA - minLen : opsA[iA++];
        curB = delB > minLen ? -(delB - minLen) : opsB[iB++];
      } else {
        throw new Error('Unreachable transform state');
      }
    }

    return [primeA, primeB];
  }

  static diffToOperation(prevText: string, nextText: string): TextOperation {
    const op = new TextOperation();
    if (prevText === nextText) {
      if (prevText.length > 0) {
        op.retain(prevText.length);
      }
      return op;
    }

    let prefix = 0;
    const minLen = Math.min(prevText.length, nextText.length);
    while (prefix < minLen && prevText.charCodeAt(prefix) === nextText.charCodeAt(prefix)) {
      prefix++;
    }

    let suffix = 0;
    while (
      suffix < minLen - prefix &&
      prevText.charCodeAt(prevText.length - 1 - suffix) ===
        nextText.charCodeAt(nextText.length - 1 - suffix)
    ) {
      suffix++;
    }

    const deleteCount = prevText.length - prefix - suffix;
    const inserted = nextText.slice(prefix, nextText.length - suffix);

    if (prefix > 0) {
      op.retain(prefix);
    }
    if (deleteCount > 0) {
      op.delete(deleteCount);
    }
    if (inserted.length > 0) {
      op.insert(inserted);
    }
    if (suffix > 0) {
      op.retain(suffix);
    }
    return op;
  }
}
