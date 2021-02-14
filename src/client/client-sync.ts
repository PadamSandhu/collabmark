import { CursorRange, OpComponent } from '../shared/types';
import { TextOperation } from '../shared/ot';
import { transformCursor } from '../shared/cursor';

export type SyncStateName =
  | 'Synchronized'
  | 'AwaitingConfirm'
  | 'AwaitingWithBuffer';

export interface OutboundOp {
  baseRev: number;
  op: OpComponent[];
  opId: string;
}

interface SyncState {
  readonly name: SyncStateName;
  applyClient(session: ClientSyncSession, op: TextOperation): SyncState;
  applyServer(
    session: ClientSyncSession,
    op: TextOperation
  ): { state: SyncState; applied: TextOperation };
  serverAck(session: ClientSyncSession): SyncState;
}

class SynchronizedState implements SyncState {
  readonly name: SyncStateName = 'Synchronized';

  applyClient(session: ClientSyncSession, op: TextOperation): SyncState {
    session.queueSend(op);
    return new AwaitingConfirmState(op);
  }

  applyServer(
    _session: ClientSyncSession,
    op: TextOperation
  ): { state: SyncState; applied: TextOperation } {
    return { state: this, applied: op };
  }

  serverAck(): SyncState {
    throw new Error('Unexpected serverAck in Synchronized state');
  }
}

class AwaitingConfirmState implements SyncState {
  readonly name: SyncStateName = 'AwaitingConfirm';
  readonly outstanding: TextOperation;

  constructor(outstanding: TextOperation) {
    this.outstanding = outstanding;
  }

  applyClient(_session: ClientSyncSession, op: TextOperation): SyncState {
    return new AwaitingWithBufferState(this.outstanding, op);
  }

  applyServer(
    _session: ClientSyncSession,
    op: TextOperation
  ): { state: SyncState; applied: TextOperation } {
    const [outstandingPrime, serverPrime] = TextOperation.transform(
      this.outstanding,
      op
    );
    return {
      state: new AwaitingConfirmState(outstandingPrime),
      applied: serverPrime,
    };
  }

  serverAck(): SyncState {
    return new SynchronizedState();
  }
}

class AwaitingWithBufferState implements SyncState {
  readonly name: SyncStateName = 'AwaitingWithBuffer';
  readonly outstanding: TextOperation;
  readonly buffer: TextOperation;

  constructor(outstanding: TextOperation, buffer: TextOperation) {
    this.outstanding = outstanding;
    this.buffer = buffer;
  }

  applyClient(_session: ClientSyncSession, op: TextOperation): SyncState {
    return new AwaitingWithBufferState(
      this.outstanding,
      TextOperation.compose(this.buffer, op)
    );
  }

  applyServer(
    _session: ClientSyncSession,
    op: TextOperation
  ): { state: SyncState; applied: TextOperation } {
    const [outstandingPrime, serverPrime1] = TextOperation.transform(
      this.outstanding,
      op
    );
    const [bufferPrime, serverPrime2] = TextOperation.transform(
      this.buffer,
      serverPrime1
    );
    return {
      state: new AwaitingWithBufferState(outstandingPrime, bufferPrime),
      applied: serverPrime2,
    };
  }

  serverAck(session: ClientSyncSession): SyncState {
    session.queueSend(this.buffer);
    return new AwaitingConfirmState(this.buffer);
  }
}

export class ClientSyncSession {
  content: string;
  revision: number;
  cursor: CursorRange | null = null;
  private state: SyncState = new SynchronizedState();
  private opSeq = 0;
  private onSend?: (outbound: OutboundOp) => void;

  constructor(
    initialContent: string,
    initialRevision: number,
    onSend?: (outbound: OutboundOp) => void
  ) {
    this.content = initialContent;
    this.revision = initialRevision;
    this.onSend = onSend;
  }

  getStateName(): SyncStateName {
    return this.state.name;
  }

  hasPendingEdits(): boolean {
    return this.state.name !== 'Synchronized';
  }

  setSendHandler(handler: (outbound: OutboundOp) => void): void {
    this.onSend = handler;
  }

  queueSend(op: TextOperation): void {
    if (!this.onSend) {
      return;
    }
    this.opSeq += 1;
    this.onSend({
      baseRev: this.revision,
      op: op.toJSON(),
      opId: `op_${this.opSeq}`,
    });
  }

  applyLocalText(nextContent: string, nextCursor?: CursorRange | null): TextOperation | null {
    if (nextContent === this.content) {
      if (nextCursor !== undefined) {
        this.cursor = nextCursor;
      }
      return null;
    }
    const op = TextOperation.diffToOperation(this.content, nextContent);
    if (op.isNoop()) {
      return null;
    }
    this.content = op.apply(this.content);
    if (nextCursor !== undefined) {
      this.cursor = nextCursor;
    } else if (this.cursor) {
      this.cursor = transformCursor(this.cursor, op, true);
    }
    this.state = this.state.applyClient(this, op);
    return op;
  }

  applyLocalOperation(op: TextOperation): void {
    if (op.isNoop()) {
      return;
    }
    this.content = op.apply(this.content);
    if (this.cursor) {
      this.cursor = transformCursor(this.cursor, op, true);
    }
    this.state = this.state.applyClient(this, op);
  }

  applyRemoteOperation(rawOp: OpComponent[], nextRevision: number): TextOperation {
    const remoteOp = TextOperation.fromJSON(rawOp);
    const { state, applied } = this.state.applyServer(this, remoteOp);
    this.state = state;
    this.content = applied.apply(this.content);
    this.revision = nextRevision;
    if (this.cursor) {
      this.cursor = transformCursor(this.cursor, applied, false);
    }
    return applied;
  }

  serverAck(nextRevision: number): void {
    this.revision = nextRevision;
    this.state = this.state.serverAck(this);
  }

  reset(content: string, revision: number): void {
    this.content = content;
    this.revision = revision;
    this.state = new SynchronizedState();
    this.cursor = null;
  }
}
