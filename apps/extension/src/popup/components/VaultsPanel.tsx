import { useState, type FormEvent } from "react";
import { t } from "../../shared/i18n";
import { send, type StateInfo, type VaultSummary } from "../../shared/messages";
import { useConfirm } from "../../ui/confirm";
import { IconEdit, IconLock, IconPlus, IconTrash } from "../../ui/icons";
import { vaultDot } from "./VaultSwitcher";

/**
 * Ayarlar → Kasalar: bu cihaza bağlı tüm kasalar tek listede.
 * Her satır: renk · ad · depolama · durum; etkin kasada depolama değiştirme.
 */
export function VaultsPanel({
  state,
  onState,
  onReload,
}: {
  state: StateInfo;
  onState: (s: StateInfo) => void;
  /** Kasa ekleme/geçiş popup'ın yeniden yüklenmesini gerektirir (kurulum veya kilit ekranı). */
  onReload: () => void;
}): JSX.Element {
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();

  const run = async (
    fn: () => Promise<StateInfo>,
    reload = false,
  ): Promise<void> => {
    setBusy(true);
    try {
      const st = await fn();
      if (reload) onReload();
      else onState(st);
    } finally {
      setBusy(false);
    }
  };

  const rename = (e: FormEvent, v: VaultSummary): void => {
    e.preventDefault();
    setEditing(null);
    if (name.trim() && name.trim() !== v.name)
      void run(() => send("vaults:rename", { id: v.id, name }));
  };

  const remove = async (v: VaultSummary): Promise<void> => {
    const ok = await confirm({
      title: t("vaultsRemove"),
      message: t("vaultsRemoveConfirm", v.name),
      confirmLabel: t("vaultsRemove"),
      danger: true,
    });
    if (ok)
      void run(
        () => send("vaults:remove", { id: v.id }),
        v.id === state.activeVault,
      );
  };

  return (
    <div>
      <div className="op-group space-y-0.5">
        {state.vaults.map((v, i) => {
          const active = v.id === state.activeVault;
          const status = !v.initialized
            ? t("vaultsNotSetUp")
            : v.open
              ? t("vaultsOpen")
              : t("vaultsLocked");
          return (
            <div
              key={v.id}
              className="group flex items-center gap-3 rounded-full bg-line/[0.05] py-2.5 pl-5 pr-2.5"
            >
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${vaultDot(i)}`}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                {editing === v.id ? (
                  <form onSubmit={(e) => rename(e, v)}>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      onBlur={(e) => rename(e, v)}
                      onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                      maxLength={40}
                      autoFocus
                      spellCheck={false}
                      className="h-8 w-full max-w-[260px] bg-line/[0.06] px-3 text-[14px] font-medium outline-none focus:ring-2 focus:ring-accent/30"
                    />
                  </form>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-medium">
                      {v.name}
                    </span>
                    {active && (
                      <span className="shrink-0 rounded-full bg-accentMuted/60 px-2 py-0.5 text-[11px] text-fg">
                        {t("vaultsDefault")}
                      </span>
                    )}
                    <span className="shrink-0 rounded-full bg-line/[0.06] px-2 py-0.5 text-[11px] text-muted">
                      {!v.open && v.initialized && (
                        <IconLock
                          size={10}
                          className="mr-1 inline -translate-y-px"
                        />
                      )}
                      {status}
                    </span>
                    {v.count !== null && (
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted">
                        {t("vaultsCount", v.count)}
                      </span>
                    )}
                  </div>
                )}
                <div className="mt-0.5 truncate font-mono text-[12px] text-muted">
                  {v.label ?? "—"}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  title={t("vaultsRename")}
                  aria-label={t("vaultsRename")}
                  onClick={() => {
                    setName(v.name);
                    setEditing(v.id);
                  }}
                  className="grid h-8 w-8 place-items-center text-muted opacity-0 transition hover:bg-line/[0.07] hover:text-fg focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <IconEdit size={14} />
                </button>
                {v.id !== "default" && (
                  <button
                    type="button"
                    title={t("vaultsRemove")}
                    aria-label={t("vaultsRemove")}
                    onClick={() => void remove(v)}
                    className="grid h-8 w-8 place-items-center text-muted opacity-0 transition hover:bg-danger/10 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <IconTrash size={14} />
                  </button>
                )}
                {active ? null : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(() => send("vaults:switch", { id: v.id }), true)
                    }
                    className="h-8 bg-line/[0.06] px-3.5 text-[12px] font-medium transition-colors hover:bg-line/[0.1]"
                  >
                    {t("vaultsMakeDefault")}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="pt-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(() => send("vaults:add", { name: "" }), true)}
          className="flex h-9 items-center gap-2 px-3 text-[13px] font-medium text-fg transition-colors hover:bg-line/[0.06]"
        >
          <IconPlus size={14} className="text-muted" />
          {t("vaultsAdd")}
        </button>
      </div>
    </div>
  );
}
