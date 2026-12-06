import { useState } from 'react';
import { X, KeyRound, Store } from 'lucide-react';
import { api, setToken } from '../api';
import type { User } from '../types';

interface AuthModalProps {
  defaultRole?: 'customer' | 'merchant';
  onClose: () => void;
  onSuccess: (user: User) => void;
}

export function AuthModal({ defaultRole = 'customer', onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(defaultRole === 'merchant' ? 'merchant@ubereats.com' : 'demo@ubereats.com');
  const [password, setPassword] = useState(defaultRole === 'merchant' ? 'merchant1234' : 'eats1234');
  const [address, setAddress] = useState('Friedrichstraße 110, 10117 Berlin');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register(name, email, password, address);
      setToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold tracking-wider text-orange-600 uppercase">KiezEats</span>
            <h2 className="text-xl font-extrabold text-zinc-900">
              {mode === 'login' ? 'Sign in to order' : 'Create your account'}
            </h2>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex rounded-xl bg-zinc-100 p-1">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 rounded-lg py-2 text-sm font-bold transition ${
              mode === 'login' ? 'bg-white text-black shadow-xs' : 'text-zinc-500'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`flex-1 rounded-lg py-2 text-sm font-bold transition ${
              mode === 'register' ? 'bg-white text-black shadow-xs' : 'text-zinc-500'
            }`}
          >
            Sign Up
          </button>
        </div>

        {mode === 'login' && (
          <div className="mb-4 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setEmail('demo@ubereats.com');
                setPassword('eats1234');
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-800 hover:border-orange-500"
            >
              <KeyRound className="h-3.5 w-3.5 text-orange-600" />
              Demo Customer
            </button>
            <button
              type="button"
              onClick={() => {
                setEmail('merchant@ubereats.com');
                setPassword('merchant1234');
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-800 hover:border-black"
            >
              <Store className="h-3.5 w-3.5 text-zinc-700" />
              Restaurant Partner
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Emma Meyer"
                className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm outline-none focus:border-black"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-zinc-600">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm outline-none focus:border-black"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-zinc-600">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm outline-none focus:border-black"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600">Delivery Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 px-3.5 py-2.5 text-sm outline-none focus:border-black"
              />
            </div>
          )}

          {error && <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-600">{error}</div>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-orange-600 py-3 text-sm font-bold text-white transition hover:bg-orange-700 disabled:opacity-50"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
