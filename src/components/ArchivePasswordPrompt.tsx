import React, { useState } from "react";
import { Lock } from "lucide-react";
import { useTranslation } from "../i18n";

interface ArchivePasswordPromptProps {
  invalid?: boolean;
  onUnlock: (password: string) => void;
}

export const ArchivePasswordPrompt: React.FC<ArchivePasswordPromptProps> = ({
  invalid = false,
  onUnlock,
}) => {
  const { t } = useTranslation();
  const [password, setPassword] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    onUnlock(password);
  };

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="archive-password-form"
      className="m-3 p-4 rounded-xl bg-slate-900/90 border border-slate-800 text-xs text-slate-200 space-y-2.5 w-full max-w-xs"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2 font-semibold text-amber-300">
        <Lock size={15} className="shrink-0" />
        <span>{t.archivePane.passwordRequiredTitle}</span>
      </div>
      <p className="text-[11px] text-slate-400 leading-relaxed">
        {invalid
          ? t.archivePane.passwordInvalidHint
          : t.archivePane.passwordRequiredHint}
      </p>
      <div className="flex items-center gap-1.5 pt-0.5">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t.archivePane.passwordPlaceholder}
          autoFocus
          data-testid="archive-password-input"
          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
        />
        <button
          type="submit"
          disabled={!password}
          data-testid="archive-password-submit"
          className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-medium transition-colors disabled:opacity-40 shrink-0"
        >
          {t.archivePane.unlockBtn}
        </button>
      </div>
    </form>
  );
};
