"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { CloseIcon } from "@/components/ui/icons";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  maxWidthClass?: string;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  maxWidthClass = "max-w-xl",
}: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-navy-deep/40 transition-opacity duration-150" />
        <RadixDialog.Content
          className={[
            "fixed left-1/2 top-1/2 z-50 w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 rounded-panel border border-line-strong bg-surface p-5 shadow-md max-h-[90vh] overflow-y-auto focus:outline-none",
            maxWidthClass,
          ].join(" ")}
        >
          <div className="flex items-start justify-between gap-4 border-b border-line pb-3">
            <div>
              <RadixDialog.Title className="font-serif text-[20px] font-semibold text-ink">
                {title}
              </RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className="mt-1 text-[13px] text-ink-soft">
                  {description}
                </RadixDialog.Description>
              ) : null}
            </div>
            <RadixDialog.Close
              aria-label="Tutup dialog"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-transparent text-ink-soft hover:border-line hover:text-ink"
            >
              <CloseIcon size={16} />
            </RadixDialog.Close>
          </div>
          <div className="mt-4">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
