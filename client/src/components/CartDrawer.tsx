import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MapPin, Minus, Plus, Tag, Trash2, X } from 'lucide-react';
import type { CartItem } from '../types';

interface CartDrawerProps {
  items: CartItem[];
  defaultAddress: string;
  diningMode: 'delivery' | 'pickup';
  onClose: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemove: (key: string) => void;
  onCheckout: (payload: { deliveryAddress: string; tip: number; promoCode: string; notes: string }) => void;
  submitting: boolean;
}

export function CartDrawer({
  items,
  defaultAddress,
  diningMode,
  onClose,
  onUpdateQty,
  onRemove,
  onCheckout,
  submitting,
}: CartDrawerProps) {
  const [address, setAddress] = useState(defaultAddress);
  const [promoCode, setPromoCode] = useState('');
  const [tip, setTip] = useState(2);
  const [notes, setNotes] = useState('');

  const restaurant = items[0]?.restaurant;
  const subtotal = items.reduce((sum, ci) => {
    const modSum = ci.selectedModifiers.reduce((s, m) => s + m.price, 0);
    return sum + (ci.menuItem.price + modSum) * ci.quantity;
  }, 0);

  const deliveryFee = diningMode === 'pickup' ? 0 : restaurant ? restaurant.delivery_fee : 0;
  const serviceFee = items.length > 0 ? Math.min(2.99, Math.max(0.99, subtotal * 0.08)) : 0;

  const normalizedPromo = promoCode.trim().toUpperCase();
  const discount =
    normalizedPromo === 'KIEZ10' || normalizedPromo === 'UBER10'
      ? Math.min(subtotal, 10)
      : normalizedPromo === 'EATS5'
        ? Math.min(subtotal, 5)
        : normalizedPromo === 'FREEDEL'
          ? deliveryFee
          : 0;

  const total = Math.max(0, subtotal + deliveryFee + serviceFee + tip - discount);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
    >
      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', damping: 28, stiffness: 300 }}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-zinc-900">Your Cart</h2>
            {restaurant && <p className="text-xs text-zinc-500">From {restaurant.name}</p>}
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="mb-3 text-4xl">🛍️</div>
            <h3 className="text-base font-bold text-zinc-900">Your cart is empty</h3>
            <p className="mt-1 text-sm text-zinc-500">Add delicious dishes from a restaurant to get started.</p>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <div className="space-y-3">
                <AnimatePresence initial={false}>
                {items.map((ci) => {
                  const modSum = ci.selectedModifiers.reduce((s, m) => s + m.price, 0);
                  const linePrice = (ci.menuItem.price + modSum) * ci.quantity;
                  return (
                    <motion.div
                      key={ci.key}
                      layout
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: 40 }}
                      className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3"
                    >
                      <div className="flex-1">
                        <div className="text-sm font-bold text-zinc-900">{ci.menuItem.name}</div>
                        {ci.selectedModifiers.length > 0 && (
                          <div className="text-xs text-zinc-500">
                            {ci.selectedModifiers.map((m) => m.name).join(', ')}
                          </div>
                        )}
                        <div className="mt-1 text-xs font-semibold text-zinc-700">€{linePrice.toFixed(2)}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5 rounded-full border border-zinc-200 px-2 py-1">
                          <button onClick={() => onUpdateQty(ci.key, -1)} className="p-0.5">
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-4 text-center text-xs font-bold">{ci.quantity}</span>
                          <button onClick={() => onUpdateQty(ci.key, 1)} className="p-0.5">
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          onClick={() => onRemove(ci.key)}
                          className="rounded-full p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-red-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
                </AnimatePresence>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-zinc-700">
                  <MapPin className="h-3.5 w-3.5 text-orange-600" />
                  Delivery Address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-black"
                />
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-zinc-700">
                  <Tag className="h-3.5 w-3.5 text-orange-600" />
                  Promo Code (try UBER10, EATS5, FREEDEL)
                </label>
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="Enter promo code"
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm uppercase outline-none focus:border-black"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-zinc-700">Courier Tip</label>
                <div className="grid grid-cols-4 gap-2">
                  {[0, 2, 3, 5].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTip(t)}
                      className={`rounded-xl border py-2 text-xs font-bold transition ${
                        tip === t ? 'border-black bg-black text-white' : 'border-zinc-200 text-zinc-700'
                      }`}
                    >
                      {t === 0 ? 'No tip' : `€${t}`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-zinc-700">Delivery Note</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ring doorbell, leave at door..."
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-black"
                />
              </div>

              <div className="space-y-1.5 rounded-2xl bg-zinc-50 p-4 text-xs text-zinc-600">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>€{subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Delivery Fee</span>
                  <span>€{deliveryFee.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Service Fee</span>
                  <span>€{serviceFee.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Courier Tip</span>
                  <span>€{tip.toFixed(2)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between font-bold text-orange-600">
                    <span>Promo ({normalizedPromo})</span>
                    <span>-€{discount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-zinc-200 pt-2 text-sm font-extrabold text-zinc-900">
                  <span>Total</span>
                  <span>€{total.toFixed(2)}</span>
                </div>
              </div>
            </div>

            <div className="border-t border-zinc-100 p-4">
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={() => onCheckout({ deliveryAddress: address, tip, promoCode: normalizedPromo, notes })}
                disabled={submitting}
                className="w-full rounded-full bg-orange-600 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:bg-orange-700 disabled:opacity-50"
              >
                {submitting ? 'Placing Order...' : `Place Order • €${total.toFixed(2)}`}
              </motion.button>
            </div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
