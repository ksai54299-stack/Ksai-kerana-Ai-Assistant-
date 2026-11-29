import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Truck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateShort } from '../lib/format';
import { useVoice } from '../context/VoiceContext';

interface SupplierRow {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  createdAt: string;
}

export const SuppliersPage: React.FC = () => {
  const { reportError } = useVoice();
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await apiRequest<SupplierRow[]>('/api/suppliers');
      setSuppliers(rows);
    } catch (err) {
      reportError(err, 'suppliers', loadSuppliers);
    } finally {
      setLoading(false);
    }
  }, [reportError]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await apiRequest('/api/suppliers', {
        method: 'POST',
        body: JSON.stringify({ name, phone, address }),
      });
      setName('');
      setPhone('');
      setAddress('');
      await loadSuppliers();
    } catch (err) {
      reportError(err, 'supplier_add');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/suppliers/${id}`, { method: 'DELETE' });
      setSuppliers((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      reportError(err, 'supplier_delete');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAdd}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Truck className="w-4 h-4 text-sky-600" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Add Wholesale Supplier
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Distributor / Mandi Name *"
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone Number"
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Market / Address"
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132E53] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {saving ? 'Adding...' : 'Add Supplier'}
          </button>
        </div>
      </form>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading suppliers...</div>
        ) : suppliers.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No wholesale suppliers added yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Supplier</th>
                  <th className="px-4 py-3 font-semibold">Phone</th>
                  <th className="px-4 py-3 font-semibold">Address</th>
                  <th className="px-4 py-3 font-semibold">Added</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {suppliers.map((sup) => (
                  <tr key={sup.id}>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                      {sup.name}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{sup.phone || '—'}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {sup.address || '—'}
                    </td>
                    <td className="px-4 py-3">{formatDateShort(sup.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(sup.id)}
                        className="text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
