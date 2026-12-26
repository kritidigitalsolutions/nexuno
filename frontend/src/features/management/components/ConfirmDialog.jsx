import { useState } from 'react';
import { RecordForm } from './AdminUi';

/**
 * Asks before a change that removes something or signs somebody out. `onConfirm` returns false, or throws,
 * when it failed: the dialog then stays open with the reason.
 */
export default function ConfirmDialog({ title, name, detail, confirmText = 'Delete', tone = 'action-danger', onConfirm, onClose, children }) {
  const [error, setError] = useState('');
  async function confirm() {
    setError('');
    try {
      if (await onConfirm() !== false) onClose();
    } catch (issue) {
      setError(issue.message || 'This could not be done.');
    }
  }
  return <RecordForm title={title} fields={[]} values={{}} error={error} onClose={onClose} onSubmit={confirm} submitText={confirmText} submitTone={tone}>
    <div className="op-wide op-confirm">
      <strong>{name}</strong>{detail && <span>{detail}</span>}
      <p>{children}</p>
    </div>
  </RecordForm>;
}
