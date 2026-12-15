import { useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2, Wrench } from 'lucide-react';
import { QuickAddToolModal } from '../components/QuickAddToolModal';
import { api } from '../services/api';
import { PublicConfig, Tool } from '../types';
import { formatCurrency } from '../utils/formatters';

interface ToolsPageProps {
  config: PublicConfig;
}

export function ToolsPage({ config }: ToolsPageProps) {
  const [tools, setTools] = useState<Tool[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingTool, setEditingTool] = useState<Tool | null>(null);

  const loadTools = async (q: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getTools({ search: q.trim() });
      setTools(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tools');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadTools(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const handleDelete = async (tool: Tool) => {
    if (!window.confirm(`Delete "${tool.name}" from tools list?`)) return;
    setError('');
    try {
      await api.deleteTool(tool._id);
      setTools((prev) => prev.filter((t) => t._id !== tool._id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete tool');
    }
  };

  const handleEditSave = async (
    tool: Tool,
    updates: { dailyRate: number; category: string; name: string },
  ) => {
    setError('');
    try {
      const updated = await api.updateTool(tool._id, updates);
      setTools((prev) => prev.map((t) => (t._id === updated._id ? updated : t)));
      setEditingTool(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tool');
    }
  };

  const handleSeedDefaults = async () => {
    setError('');
    try {
      await api.seedTools();
      await loadTools(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample tools');
    }
  };

  const cur = config.currencySymbol;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            Tools Catalog
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Manage mechanical tools and their daily rental rates.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Add New Tool
        </button>
      </div>

      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter tools by name or category..."
            className="w-full pl-10 pr-4 py-2.5 sm:py-2 border border-slate-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading tools...
          </div>
        ) : tools.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Wrench className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              No tools found.
            </p>
            {!search && (
              <button
                type="button"
                onClick={handleSeedDefaults}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Load 20 Default Mechanical Tools
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {tools.map((tool) => (
                <div key={tool._id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 text-base">
                        {tool.name}
                      </p>
                      <span className="inline-block mt-0.5 text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {tool.category}
                      </span>
                    </div>
                    <p className="font-extrabold text-slate-900 text-sm shrink-0">
                      {formatCurrency(tool.dailyRate, cur)}/day
                    </p>
                  </div>

                  {tool.description && (
                    <p className="text-xs text-slate-500">{tool.description}</p>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditingTool(tool)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(tool)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Tool Name</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Daily Rate</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {tools.map((tool) => (
                    <tr key={tool._id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{tool.name}</div>
                        {tool.description && (
                          <div className="text-xs text-slate-500">
                            {tool.description}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{tool.category}</td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900">
                        {formatCurrency(tool.dailyRate, cur)}/day
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => setEditingTool(tool)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(tool)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {showAddModal && (
        <QuickAddToolModal
          currencySymbol={cur}
          onClose={() => setShowAddModal(false)}
          onCreated={(created) => {
            setTools((prev) =>
              [...prev, created].sort((a, b) => a.name.localeCompare(b.name)),
            );
            setShowAddModal(false);
          }}
        />
      )}

      {editingTool && (
        <EditToolInlineModal
          tool={editingTool}
          currencySymbol={cur}
          onClose={() => setEditingTool(null)}
          onSave={(updates) => handleEditSave(editingTool, updates)}
        />
      )}
    </div>
  );
}

function EditToolInlineModal({
  tool,
  currencySymbol,
  onClose,
  onSave,
}: {
  tool: Tool;
  currencySymbol: string;
  onClose: () => void;
  onSave: (updates: {
    name: string;
    dailyRate: number;
    category: string;
  }) => void;
}) {
  const [name, setName] = useState(tool.name);
  const [dailyRate, setDailyRate] = useState(String(tool.dailyRate));
  const [category, setCategory] = useState(tool.category);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            name: name.trim(),
            dailyRate: Number(dailyRate),
            category: category.trim() || 'General',
          });
        }}
        className="bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-4 border border-slate-200"
      >
        <h3 className="text-base font-bold text-slate-900">
          Edit Tool — {tool.name}
        </h3>
        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
            Tool Name
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Daily Rate ({currencySymbol})
            </label>
            <input
              type="number"
              required
              min="0"
              step="0.01"
              value={dailyRate}
              onChange={(e) => setDailyRate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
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
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-sm cursor-pointer"
          >
            Save Changes
          </button>
        </div>
      </form>
    </div>
  );
}
