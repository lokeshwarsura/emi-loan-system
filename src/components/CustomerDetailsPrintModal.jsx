import { useEffect, useRef, useState } from "react";
import { PlusIcon, PrinterIcon, XIcon } from "./Icons";

const DEFAULT_FIELD_TITLES = [
  "BAC No",
  "Name of the Member",
  "Designation",
  "GN Number",
  "Unit",
  "Case Number",
];

let nextRowSeq = 1;
const createDefaultRows = () =>
  DEFAULT_FIELD_TITLES.map((title) => ({
    id: `default-${nextRowSeq++}`,
    title,
    value: "",
  }));

export default function CustomerDetailsPrintModal({
  activeView = "scheduler",
  onCancel,
  onConfirmPrint,
  confirmLabel = "Print Statement",
}) {
  // Always initialized fresh with the six default blank rows on every open;
  // never persisted to localStorage, sessionStorage, or loan records.
  const [rows, setRows] = useState(createDefaultRows);
  const firstValueInputRef = useRef(null);
  const lastRowTitleRef = useRef(null);
  const addedRowRef = useRef(false);

  useEffect(() => {
    if (firstValueInputRef.current) {
      firstValueInputRef.current.focus();
    }
  }, []);

  useEffect(() => {
    if (addedRowRef.current && lastRowTitleRef.current) {
      lastRowTitleRef.current.focus();
      addedRowRef.current = false;
    }
  }, [rows.length]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  const updateRow = (id, key, val) => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [key]: val } : row))
    );
  };

  const deleteRow = (id) => {
    setRows((prev) => prev.filter((row) => row.id !== id));
  };

  const addCustomRow = () => {
    addedRowRef.current = true;
    setRows((prev) => [
      ...prev,
      { id: `custom-${nextRowSeq++}`, title: "", value: "" },
    ]);
  };

  const filledRows = rows.filter(
    (row) => row.title.trim() !== "" && row.value.trim() !== ""
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirmPrint(
      filledRows.map((row) => ({
        id: row.id,
        title: row.title,
        value: row.value,
      }))
    );
  };

  const statementName =
    activeView === "outstanding"
      ? "Outstanding Balance Statement"
      : "Loan Account Statement";

  return (
    <div
      className="print-hidden fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/25 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-details-title"
        className="animate-fade-up w-full max-w-[620px] rounded-2xl bg-surface border border-line shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="h-[3px] w-full bg-gold shrink-0" aria-hidden="true" />

        {/* Header */}
        <div className="px-6 py-4 border-b border-line flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2
              id="customer-details-title"
              className="font-heading text-[16px] font-semibold text-ink leading-tight"
            >
              Customer Details
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              Preparing <span className="font-medium text-ink-secondary">{statementName}</span>.
              Only fields with both a title and value will appear on the statement.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-alt transition-colors shrink-0"
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Editable Rows */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="px-6 py-4 overflow-y-auto ledger-scroll flex-1 min-h-0 space-y-2.5">
            {rows.length > 0 && (
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_32px] gap-2.5 px-0.5 pb-1 text-[11px] font-semibold text-ink-muted">
                <span>Field Title</span>
                <span>Field Value</span>
                <span className="sr-only">Remove</span>
              </div>
            )}

            {rows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line-strong bg-surface-subtle px-4 py-6 text-center text-xs text-ink-muted">
                No customer detail fields added. Click <span className="font-medium text-ink">+ Add Detail</span> to include custom fields, or continue to print without this section.
              </div>
            ) : (
              rows.map((row, index) => (
                <div
                  key={row.id}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_32px] gap-2.5 items-center"
                >
                  <input
                    ref={index === rows.length - 1 ? lastRowTitleRef : null}
                    type="text"
                    value={row.title}
                    onChange={(e) => updateRow(row.id, "title", e.target.value)}
                    placeholder="Field title"
                    aria-label={`Field title row ${index + 1}`}
                    className="field-control h-9 w-full rounded-lg px-3 text-[13px] font-medium"
                  />
                  <input
                    ref={index === 0 ? firstValueInputRef : null}
                    type="text"
                    value={row.value}
                    onChange={(e) => updateRow(row.id, "value", e.target.value)}
                    placeholder="Enter value (optional)"
                    aria-label={`Field value for ${row.title || `row ${index + 1}`}`}
                    className="field-control h-9 w-full rounded-lg px-3 text-[13px]"
                  />
                  <button
                    type="button"
                    onClick={() => deleteRow(row.id)}
                    aria-label={`Remove ${row.title || `row ${index + 1}`}`}
                    title={`Delete ${row.title || "field"}`}
                    className="h-9 w-8 rounded-lg inline-flex items-center justify-center border border-transparent hover:border-crimson-line hover:bg-crimson-soft/70 text-ink-muted hover:text-crimson transition-colors"
                  >
                    <XIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={addCustomRow}
                className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-dashed border-powder-blue bg-soft-blue/40 hover:bg-soft-blue text-xs font-semibold text-ink transition-colors"
              >
                <PlusIcon className="w-3.5 h-3.5" />
                Add Detail
              </button>
              <span className="text-[11px] text-ink-muted">
                {filledRows.length > 0
                  ? `${filledRows.length} of ${rows.length} ${rows.length === 1 ? "field" : "fields"} will print`
                  : "Optional · blank rows are skipped on print"}
              </span>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="px-6 py-3.5 border-t border-line bg-surface-subtle flex items-center justify-between gap-3 shrink-0">
            <span className="text-[11px] text-ink-muted hidden sm:inline">
              Details are used for this printout only and are not saved.
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onCancel}
                className="h-9 px-3.5 rounded-lg border border-line bg-surface hover:bg-surface-alt text-xs font-medium text-ink-secondary hover:text-ink transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-royal hover:bg-royal-hover text-white text-xs font-semibold transition-colors shadow-sm"
              >
                <PrinterIcon className="w-3.5 h-3.5" />
                {confirmLabel}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
