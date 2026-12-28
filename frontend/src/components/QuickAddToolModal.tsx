import { FormEvent, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../services/api';
import { Tool } from '../types';

interface QuickAddToolModalProps {
  currencySymbol: string;
  onClose: () => void;
  onCreated: (tool: Tool) => void;
}

export function QuickAddToolModal({
  currencySymbol,
  onClose,
  onCreated,
}: QuickAddToolModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Mechanical');
  const [dailyRate, setDailyRate] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const created = await api.createTool({
        name: name.trim(),
        category: category.trim() || 'General',
        dailyRate: Number(dailyRate),
        description: description.trim(),
      });
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create tool');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 bg-slate-900 text-white">
          <h3 className="font-semibold text-base">Add New Tool</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Tool Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Bosch Hammer Drill GBH 2-26"
              className="w-full px-3 py-2.5 sm:py-2 border border-slate-300 rounded-xl sm:rounded-lg text-base sm:text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                Daily Rent ({currencySymbol}) *
              </label>
              <input
                type="number"
                inputMode="decimal"
                required
                min="0"
                step="0.01"
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
                placeholder="250"
                className="w-full px-3 py-2.5 sm:py-2 border border-slate-300 rounded-xl sm:rounded-lg text-base sm:text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                Category
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Drilling / Cutting"
                className="w-full px-3 py-2.5 sm:py-2 border border-slate-300 rounded-xl sm:rounded-lg text-base sm:text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Notes / Specifications
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional tool specs or condition note"
              className="w-full px-3 py-2.5 sm:py-2 border border-slate-300 rounded-xl sm:rounded-lg text-base sm:text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-3 sm:py-2 rounded-xl sm:rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-3 sm:py-2 rounded-xl sm:rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Adding...' : 'Save Tool'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
