import type { ReactNode } from "react";

export interface DocumentHeaderItem {
  label: string;
  value: ReactNode;
}

export interface DocumentHeaderBlockProps {
  items: DocumentHeaderItem[];
  className?: string;
}

// DESIGN.md 2.1: Blok kepala dokumen dengan garis tipis atas-bawah tanpa kartu.
function getGridColumnsClass(itemCount: number): string {
  if (itemCount <= 6) {
    return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6";
  }
  if (itemCount <= 8) {
    return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4";
  }
  // 9 item (AssessmentWorkpaper): 3x3 di layar menengah, 5+4 di desktop lebar agar tidak mepet dalam 1 baris.
  return "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5";
}

export function DocumentHeaderBlock({
  items,
  className = "",
}: DocumentHeaderBlockProps) {
  return (
    <dl
      className={[
        "grid gap-x-8 gap-y-4 border-y border-line py-4",
        getGridColumnsClass(items.length),
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-[12px] text-ink-soft">{item.label}</dt>
          <dd className="mt-1 text-[14px] font-semibold leading-snug text-ink tabular-nums break-words">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
