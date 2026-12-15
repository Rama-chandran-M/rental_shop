import { useState } from 'react';
import { Database, Trash2 } from 'lucide-react';
import { devToolsApi } from '../services/devToolsApi';

interface DevDataControlsProps {
  onChanged: () => void;
}

export function DevDataControls({ onChanged }: DevDataControlsProps) {
  const [busy, setBusy] = useState<'idle' | 'inject' | 'delete'>('idle');
  const [statusMsg, setStatusMsg] = useState('');

  const handleInject = async () => {
    setBusy('inject');
    setStatusMsg('');
    try {
      const res = await devToolsApi.injectDummyBills(300);
      setStatusMsg(`Injected ${res.insertedBills} dummy bills.`);
      onChanged();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to inject data');
    } finally {
      setBusy('idle');
    }
  };

  const handleDeleteAll = async () => {
    if (
      !window.confirm(
        'Delete ALL bills, tools, and counters from the database? This cannot be undone.',
      )
    ) {
      return;
    }
    setBusy('delete');
    setStatusMsg('');
    try {
      const res = await devToolsApi.clearAllData();
      setStatusMsg(
        `Deleted ${res.deletedBills} bills & ${res.deletedTools} tools.`,
      );
      onChanged();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to delete data');
    } finally {
      setBusy('idle');
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={busy !== 'idle'}
          onClick={handleInject}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-medium disabled:opacity-50 cursor-pointer"
        >
          <Database className="w-3 h-3" />
          {busy === 'inject' ? 'Injecting...' : 'Inject Dummy Data'}
        </button>

        <button
          type="button"
          disabled={busy !== 'idle'}
          onClick={handleDeleteAll}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium disabled:opacity-50 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
          {busy === 'delete' ? 'Deleting...' : 'Delete All Data'}
        </button>
      </div>

      {statusMsg && <span className="text-slate-500">{statusMsg}</span>}
    </div>
  );
}
