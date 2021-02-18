import * as React from 'react';
import clsx from 'clsx';
import { DiffLine, RevisionRecord, SnapshotRecord } from '../../shared/types';

export interface RevisionTimelineProps {
  open: boolean;
  revisions: RevisionRecord[];
  snapshots: SnapshotRecord[];
  selectedSnapshotId: string | null;
  diffLines: DiffLine[];
  onClose: () => void;
  onCreateSnapshot: (label: string) => void;
  onSelectSnapshot: (snapshotId: string) => void;
  onRestoreSnapshot: (snapshotId: string) => void;
}

export const RevisionTimeline: React.FC<RevisionTimelineProps> = ({
  open,
  revisions,
  snapshots,
  selectedSnapshotId,
  diffLines,
  onClose,
  onCreateSnapshot,
  onSelectSnapshot,
  onRestoreSnapshot,
}) => {
  const [label, setLabel] = React.useState('');

  if (!open) {
    return null;
  }

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onCreateSnapshot(label.trim());
    setLabel('');
  };

  return (
    <aside
      className="cm-timeline-drawer"
      aria-label="Revision history and snapshots"
    >
      <div className="cm-drawer-header">
        <h2 className="cm-drawer-title">Revisions &amp; Snapshots</h2>
        <button
          type="button"
          className="cm-btn"
          aria-label="Close history drawer"
          onClick={onClose}
        >
          Close
        </button>
      </div>

      <form className="cm-snapshot-form" onSubmit={handleSubmit}>
        <label htmlFor="cm-snapshot-label" className="cm-field-label">
          Save Named Snapshot
        </label>
        <div className="cm-snapshot-row">
          <input
            id="cm-snapshot-label"
            type="text"
            className="cm-input"
            placeholder="Pre-review baseline"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <button type="submit" className="cm-btn cm-btn-primary">
            Save
          </button>
        </div>
      </form>

      <div className="cm-drawer-section">
        <h3 className="cm-section-heading">{`Snapshots (${snapshots.length})`}</h3>
        {snapshots.length === 0 ? (
          <p className="cm-empty-note">No snapshots saved yet.</p>
        ) : (
          <ul className="cm-list-reset">
            {snapshots.map((snap) => {
              const active = snap.id === selectedSnapshotId;
              return (
                <li
                  key={snap.id}
                  className={clsx('cm-snapshot-item', active && 'cm-snapshot-active')}
                >
                  <div className="cm-snapshot-meta">
                    <strong>{snap.label}</strong>
                    <span>
                      r{snap.rev} · {snap.created_by}
                    </span>
                  </div>
                  <div className="cm-snapshot-actions">
                    <button
                      type="button"
                      className="cm-btn"
                      onClick={() => onSelectSnapshot(snap.id)}
                    >
                      Diff
                    </button>
                    <button
                      type="button"
                      className="cm-btn cm-btn-warn"
                      onClick={() => onRestoreSnapshot(snap.id)}
                    >
                      Restore
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {selectedSnapshotId && diffLines.length > 0 && (
        <div className="cm-drawer-section">
          <h3 className="cm-section-heading">Diff vs Current</h3>
          <pre className="cm-diff-view">
            {diffLines.map((line, idx) => (
              <div key={idx} className={clsx('cm-diff-line', `cm-diff-${line.type}`)}>
                <span className="cm-diff-prefix">
                  {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                </span>
                <span>{line.text}</span>
              </div>
            ))}
          </pre>
        </div>
      )}

      <div className="cm-drawer-section">
        <h3 className="cm-section-heading">{`Recent Revisions (${revisions.length})`}</h3>
        {revisions.length === 0 ? (
          <p className="cm-empty-note">No revisions recorded yet.</p>
        ) : (
          <ul className="cm-list-reset cm-revision-list">
            {revisions.map((rev) => (
              <li key={`${rev.doc_id}-${rev.rev}`} className="cm-revision-item">
                <span>r{rev.rev}</span>
                <span>{rev.author_id}</span>
                <time dateTime={rev.created_at}>
                  {rev.created_at.slice(11, 19)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
};
