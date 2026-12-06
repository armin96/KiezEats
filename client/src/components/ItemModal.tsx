import { useState } from 'react';
import { motion } from 'framer-motion';
import { Minus, Plus, X } from 'lucide-react';
import type { MenuItem, ModifierGroup } from '../types';

interface ItemModalProps {
  item: MenuItem;
  onClose: () => void;
  onAdd: (item: MenuItem, quantity: number, modifiers: { name: string; price: number }[]) => void;
}

export function ItemModal({ item, onClose, onAdd }: ItemModalProps) {
  let groups: ModifierGroup[] = [];
  try {
    groups = JSON.parse(item.modifiers_json || '[]');
  } catch {
    groups = [];
  }

  const [quantity, setQuantity] = useState(1);
  const [selected, setSelected] = useState<Record<string, { name: string; price: number }>>(() => {
    const initial: Record<string, { name: string; price: number }> = {};
    for (const g of groups) {
      if (g.options.length > 0) initial[g.title] = g.options[0];
    }
    return initial;
  });

  const selectedList = Object.values(selected);
  const modTotal = selectedList.reduce((sum, m) => sum + m.price, 0);
  const unitPrice = item.price + modTotal;
  const lineTotal = unitPrice * quantity;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 60, opacity: 0, scale: 0.96 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 60, opacity: 0, scale: 0.96 }}
        transition={{ type: 'spring', damping: 26, stiffness: 320 }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl"
      >
        <div className="relative h-52 w-full shrink-0 bg-zinc-100">
          <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
          <button
            onClick={onClose}
            className="absolute top-3 right-3 rounded-full bg-white p-2 text-zinc-900 shadow-md hover:bg-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <h3 className="text-xl font-extrabold text-zinc-900">{item.name}</h3>
          <p className="mt-1 text-sm text-zinc-500">{item.description}</p>
          <div className="mt-2 text-base font-bold text-zinc-900">€{item.price.toFixed(2)}</div>

          {groups.map((group) => (
            <div key={group.title} className="mt-5 border-t border-zinc-100 pt-4">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-sm font-bold text-zinc-900">{group.title}</h4>
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-600">
                  Required
                </span>
              </div>
              <div className="space-y-2">
                {group.options.map((opt) => {
                  const isChecked = selected[group.title]?.name === opt.name;
                  return (
                    <label
                      key={opt.name}
                      onClick={() => setSelected((prev) => ({ ...prev, [group.title]: opt }))}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-sm transition ${
                        isChecked ? 'border-black bg-zinc-50 font-semibold' : 'border-zinc-200 hover:border-zinc-300'
                      }`}
                    >
                      <span>{opt.name}</span>
                      <span className="text-zinc-600">{opt.price > 0 ? `+€${opt.price.toFixed(2)}` : 'Free'}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3 border-t border-zinc-100 bg-white p-4">
          <div className="flex items-center gap-3 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-2">
            <button
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="rounded-full p-1 hover:bg-zinc-200"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-5 text-center text-sm font-bold">{quantity}</span>
            <button onClick={() => setQuantity((q) => q + 1)} className="rounded-full p-1 hover:bg-zinc-200">
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={() => onAdd(item, quantity, selectedList)}
            className="flex-1 rounded-full bg-black py-3.5 text-sm font-bold text-white transition hover:bg-zinc-800"
          >
            Add {quantity} to order • €{lineTotal.toFixed(2)}
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}
