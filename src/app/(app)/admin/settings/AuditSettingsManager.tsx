"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { updateAppSettingAction } from "@/modules/standards/actions";

export interface AppSettingItem {
  id: string;
  key: string;
  value: string;
  description: string | null;
}

export function AuditSettingsManager({
  appSettings,
}: {
  appSettings: AppSettingItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  function handleSave(key: string, value: string) {
    setMessage(null);
    startTransition(async () => {
      const res = await updateAppSettingAction({ key, value });
      if (!res.ok) {
        setMessage({
          tone: "err",
          text: res.error ?? "Gagal menyimpan pengaturan.",
        });
        return;
      }
      setMessage({
        tone: "ok",
        text: `Pengaturan ${key} diperbarui.`,
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {message ? (
        <div
          role={message.tone === "err" ? "alert" : "status"}
          className={`rounded-control border px-4 py-2.5 text-[14px] ${
            message.tone === "err"
              ? "border-danger bg-status-major-bg/50 text-danger"
              : "border-success-text/40 bg-status-compliance-bg text-success-text"
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {appSettings.map((setting) => (
          <SettingRow
            key={setting.id}
            item={setting}
            disabled={isPending}
            onSave={(value) => handleSave(setting.key, value)}
          />
        ))}
      </div>
    </div>
  );
}

function SettingRow({
  item,
  disabled,
  onSave,
}: {
  item: AppSettingItem;
  disabled: boolean;
  onSave: (value: string) => void;
}) {
  const [val, setVal] = useState(item.value);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(val);
      }}
      className="flex items-end gap-3 rounded-panel border border-line bg-surface p-4"
    >
      <div className="flex-1">
        <Field
          id={`setting-${item.key}`}
          label={item.key}
          hint={item.description ?? undefined}
          required
        >
          <Input
            id={`setting-${item.key}`}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            required
          />
        </Field>
      </div>
      <Button type="submit" variant="secondary" size="sm" disabled={disabled}>
        Simpan
      </Button>
    </form>
  );
}
