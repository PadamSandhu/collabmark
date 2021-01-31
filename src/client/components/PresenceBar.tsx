import * as React from 'react';
import clsx from 'clsx';
import { CollaboratorPresence, DocStatus } from '../../shared/types';
import { selectionLabel } from '../../shared/cursor';
import { SyncStateName } from '../client-sync';

export interface PresenceBarProps {
  title: string;
  status: DocStatus;
  revision: number;
  connected: boolean;
  syncState: SyncStateName;
  peers: CollaboratorPresence[];
  content: string;
  showHistory: boolean;
  onStatusChange: (status: DocStatus) => void;
  onToggleHistory: () => void;
  onSaveSnapshot: () => void;
}

const SYNC_LABELS: Record<SyncStateName, string> = {
  Synchronized: 'Synced',
  AwaitingConfirm: 'Syncing...',
  AwaitingWithBuffer: 'Buffered',
};

export const PresenceBar: React.FC<PresenceBarProps> = ({
  title,
  status,
  revision,
  connected,
  syncState,
  peers,
  content,
  showHistory,
  onStatusChange,
  onToggleHistory,
  onSaveSnapshot,
}) => {
  return (
    <header className="cm-presence-bar">
      <div className="cm-presence-left">
        <h1 className="cm-doc-title">{title}</h1>
        <span className="cm-rev-chip">{`rev ${revision}`}</span>
        <label htmlFor="cm-active-status" className="visually-hidden">
          Document status
        </label>
        <select
          id="cm-active-status"
          className={clsx('cm-status-select', `cm-status-${status}`)}
          value={status}
          onChange={(e) => onStatusChange(e.target.value as DocStatus)}
        >
          <option value="draft">draft</option>
          <option value="review">review</option>
          <option value="accepted">accepted</option>
          <option value="superseded">superseded</option>
        </select>
      </div>

      <div className="cm-presence-right">
        <div
          className={clsx(
            'cm-conn-indicator',
            connected ? 'cm-conn-online' : 'cm-conn-offline'
          )}
          aria-live="polite"
        >
          <span className="cm-conn-dot" aria-hidden="true" />
          <span>{connected ? SYNC_LABELS[syncState] : 'Offline'}</span>
        </div>

        <ul className="cm-peer-list" aria-label="Active collaborators">
          {peers.map((peer) => (
            <li
              key={peer.clientId}
              className="cm-peer-badge"
              style={{ borderColor: peer.color }}
            >
              <span
                className="cm-peer-dot"
                style={{ backgroundColor: peer.color }}
                aria-hidden="true"
              />
              <span className="cm-peer-name">{peer.name}</span>
              <span className="cm-peer-cursor">
                {selectionLabel(content, peer.cursor)}
              </span>
            </li>
          ))}
        </ul>

        <button type="button" className="cm-btn" onClick={onSaveSnapshot}>
          Snapshot
        </button>
        <button
          type="button"
          className={clsx('cm-btn', showHistory && 'cm-btn-active')}
          aria-expanded={showHistory}
          onClick={onToggleHistory}
        >
          History
        </button>
      </div>
    </header>
  );
};
