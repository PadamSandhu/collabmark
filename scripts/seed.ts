import * as path from 'path';
import { TextOperation } from '../src/shared/ot';
import { WorkspaceStore } from '../src/server/store';

export async function seedWorkspace(store: WorkspaceStore): Promise<void> {
  if (store.listDocs().length > 0) {
    return;
  }

  const rfc14 = store.createDoc({
    id: 'rfc-014',
    slug: 'rfc-014-distributed-rate-limiter',
    title: 'RFC-014: Sliding-Window Rate Limiter',
    status: 'accepted',
    content: [
      '# RFC-014: Sliding-Window Rate Limiter',
      '',
      '## Motivation',
      'Edge gateways require bounded-memory request throttling across multi-region clusters.',
      '',
      '## Design',
      '- Use two-bucket weighted counters with 60s epoch granularity.',
      '- Sync hot tenant quotas asynchronously every 250ms.',
      '',
    ].join('\n'),
  });

  const op14 = new TextOperation()
    .retain(rfc14.content.length)
    .insert('## Rollout\nShadow mode on 5% of ingress traffic before enforcement.\n');
  store.applyRevision(rfc14.id, rfc14.revision, 'elena.rostova', op14);
  store.createSnapshot(rfc14.id, 'Accepted Baseline', 'elena.rostova');

  const rfc19 = store.createDoc({
    id: 'rfc-019',
    slug: 'rfc-019-idempotency-ledger',
    title: 'RFC-019: Idempotency Key Ledger Protocol',
    status: 'review',
    content: [
      '# RFC-019: Idempotency Key Ledger Protocol',
      '',
      '## Summary',
      'Guarantee at-most-once mutation semantics for retried client write requests.',
      '',
      '## Storage Schema',
      '```sql',
      'CREATE TABLE idempotency_keys (',
      '  tenant_id TEXT NOT NULL,',
      '  key_hash TEXT NOT NULL,',
      '  response_blob BLOB,',
      '  expires_at INTEGER NOT NULL',
      ');',
      '```',
      '',
    ].join('\n'),
  });

  const op19 = new TextOperation()
    .retain(rfc19.content.length)
    .insert('## Failure Modes\nReturn 409 Conflict when payload digest differs from original.\n');
  store.applyRevision(rfc19.id, rfc19.revision, 'marcus.vance', op19);
  store.createSnapshot(rfc19.id, 'Pre-Architecture Review', 'marcus.vance');

  store.createDoc({
    id: 'rfc-023',
    slug: 'rfc-023-webhook-key-rotation',
    title: 'RFC-023: Dual-Key Webhook HMAC Rotation',
    status: 'draft',
    content: [
      '# RFC-023: Dual-Key Webhook HMAC Rotation',
      '',
      '## Problem',
      'Single-secret webhook verification causes dropped deliveries during key rollover.',
      '',
      '## Proposal',
      'Emit `X-Signature-Ed25519` headers carrying both active and previous key IDs for 24h.',
      '',
    ].join('\n'),
  });

  store.createDoc({
    id: 'rfc-008',
    slug: 'rfc-008-legacy-xml-transport',
    title: 'RFC-008: Legacy Batch XML Transport',
    status: 'superseded',
    content: [
      '# RFC-008: Legacy Batch XML Transport',
      '',
      'Superseded by RFC-019 and gRPC streaming ingestion.',
      '',
    ].join('\n'),
  });
}

if (require.main === module) {
  const dbPath =
    process.env.COLLABMARK_DB || path.join(process.cwd(), 'collabmark.sqlite');
  WorkspaceStore.open(dbPath)
    .then(async (store) => {
      await seedWorkspace(store);
      const count = store.listDocs().length;
      store.close();
      process.stdout.write(`Seeded ${count} RFC documents into ${dbPath}\n`);
    })
    .catch((err) => {
      process.stderr.write(`Seed failed: ${err.message}\n`);
      process.exit(1);
    });
}
