"use client";

import {
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
} from "@tanstack/react-table";

const coreFeatures = tableFeatures({});

export type DataTableFeatures = typeof coreFeatures;

export interface DataTableProps<TData extends RowData> {
  data: TData[];
  columns: ColumnDef<DataTableFeatures, TData, unknown>[];
  emptyMessage?: string;
  caption?: string;
}

export function DataTable<TData extends RowData>({
  data,
  columns,
  emptyMessage = "Tidak ada data yang cocok.",
  caption,
}: DataTableProps<TData>) {
  const table = useTable({
    features: coreFeatures,
    data,
    columns,
  });

  if (data.length === 0) {
    return (
      <div className="rounded-panel border border-line bg-surface px-4 py-6 text-[14px] text-ink-soft">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto rounded-panel border border-line bg-surface">
      <table className="w-full border-collapse text-left text-[15px]">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id} className="border-b border-line bg-paper">
              {headerGroup.headers.map((header) => (
                <th
                  key={header.id}
                  scope="col"
                  className="px-3 py-2.5 text-[13px] font-semibold text-ink-soft whitespace-nowrap"
                >
                  {header.isPlaceholder ? null : (
                    <table.FlexRender header={header} />
                  )}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-line">
          {table.getRowModel().rows.map((row) => (
            <tr
              key={row.id}
              className="min-h-[40px] hover:bg-paper/60 transition-colors duration-100"
            >
              {row.getAllCells().map((cell) => (
                <td key={cell.id} className="px-3 py-2.5 align-top text-ink">
                  <table.FlexRender cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
