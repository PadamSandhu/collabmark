import * as React from 'react';
import clsx from 'clsx';
import { DocStatus, RfcDocumentSummary } from '../../shared/types';

export interface DocSidebarProps {
  docs: RfcDocumentSummary[];
  activeDocId: string | null;
  searchQuery: string;
  statusFilter: DocStatus | 'all';
  onSearchChange: (value: string) => void;
  onStatusFilterChange: (status: DocStatus | 'all') => void;
  onSelectDoc: (id: string) => void;
  onCreateDoc: (title: string, status: DocStatus) => void;
}

const FILTER_OPTIONS: Array<{ value: DocStatus | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'review', label: 'Review' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'superseded', label: 'Superseded' },
];

export const DocSidebar: React.FC<DocSidebarProps> = ({
  docs,
  activeDocId,
  searchQuery,
  statusFilter,
  onSearchChange,
  onStatusFilterChange,
  onSelectDoc,
  onCreateDoc,
}) => {
  const [newTitle, setNewTitle] = React.useState('');
  const [newStatus, setNewStatus] = React.useState<DocStatus>('draft');

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) {
      return;
    }
    onCreateDoc(trimmed, newStatus);
    setNewTitle('');
  };

  return (
    <aside className="cm-sidebar" aria-label="RFC Workspace Documents">
      <div className="cm-sidebar-header">
        <div className="cm-brand">CollabMark</div>
        <span className="cm-doc-count">{`${docs.length} RFCs`}</span>
      </div>

      <div className="cm-search-box">
        <label htmlFor="cm-doc-search" className="visually-hidden">
          Search RFC documents
        </label>
        <input
          id="cm-doc-search"
          type="search"
          className="cm-input"
          placeholder="Search RFCs by title or slug..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      <div className="cm-filter-pills" role="group" aria-label="Filter by RFC status">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={clsx(
              'cm-pill',
              statusFilter === opt.value && 'cm-pill-active'
            )}
            aria-pressed={statusFilter === opt.value}
            onClick={() => onStatusFilterChange(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <nav className="cm-doc-list" aria-label="Document list">
        {docs.length === 0 ? (
          <p className="cm-empty-note">No documents match the current filter.</p>
        ) : (
          <ul className="cm-list-reset">
            {docs.map((doc) => {
              const selected = doc.id === activeDocId;
              return (
                <li key={doc.id}>
                  <button
                    type="button"
                    className={clsx('cm-doc-item', selected && 'cm-doc-item-active')}
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => onSelectDoc(doc.id)}
                  >
                    <div className="cm-doc-item-top">
                      <span className="cm-doc-item-title">{doc.title}</span>
                      <span className={clsx('cm-status-badge', `cm-status-${doc.status}`)}>
                        {doc.status}
                      </span>
                    </div>
                    <div className="cm-doc-item-meta">
                      <span>{doc.slug}</span>
                      <span>r{doc.revision}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <form className="cm-new-doc-form" onSubmit={handleSubmit}>
        <label htmlFor="cm-new-doc-title" className="cm-field-label">
          New RFC
        </label>
        <input
          id="cm-new-doc-title"
          type="text"
          className="cm-input"
          placeholder="RFC-042: Service Mesh Auth"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
        />
        <div className="cm-new-doc-actions">
          <label htmlFor="cm-new-doc-status" className="visually-hidden">
            Initial status
          </label>
          <select
            id="cm-new-doc-status"
            className="cm-select"
            value={newStatus}
            onChange={(e) => setNewStatus(e.target.value as DocStatus)}
          >
            <option value="draft">Draft</option>
            <option value="review">Review</option>
            <option value="accepted">Accepted</option>
            <option value="superseded">Superseded</option>
          </select>
          <button type="submit" className="cm-btn cm-btn-primary">
            Create
          </button>
        </div>
      </form>
    </aside>
  );
};
