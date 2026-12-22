import { Lock } from 'lucide-react';
import { useState } from 'react';

interface PasswordPromptProps {
  fileName: string;
  incorrect: boolean;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}

export function PasswordPrompt({ fileName, incorrect, onSubmit, onCancel }: PasswordPromptProps) {
  const [password, setPassword] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    onSubmit(password);
  };

  return (
    <div className="mx-auto max-w-[480px] px-6 py-24">
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[#E2E6EC] bg-white p-8 space-y-5"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#B45309]">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              Password required
            </h2>
            <p className="text-xs text-[#64748B] truncate">{fileName}</p>
          </div>
        </div>

        <p className="text-sm text-[#475569]">
          This PDF is encrypted. Enter its password to unlock and scan its pages locally in your
          browser.
        </p>

        <div className="space-y-1.5">
          <label htmlFor="pdf-password" className="block text-xs font-medium text-[#334155]">
            Document password
          </label>
          <input
            id="pdf-password"
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            className={`w-full rounded-lg border px-3.5 py-2.5 text-sm text-[#0F172A] focus:outline-none focus:ring-2 ${
              incorrect
                ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20'
                : 'border-[#CBD5E1] focus:border-[#1D4ED8] focus:ring-[#1D4ED8]/20'
            }`}
          />
          {incorrect && (
            <p className="text-xs font-medium text-[#B91C1C]">
              Incorrect password. Please try again.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#E2E6EC] px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!password}
            className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer"
          >
            Unlock & Scan
          </button>
        </div>
      </form>
    </div>
  );
}
