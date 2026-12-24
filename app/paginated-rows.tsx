"use client";

import { Fragment, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const pageSize = 10;

export default function PaginatedRows<T>({ rows, label, children }: {
  rows: readonly T[];
  label: string;
  children: (visibleRows: readonly T[]) => ReactNode;
}) {
  const [requestedPage, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(requestedPage, pageCount);
  if (page !== requestedPage) setPage(page);
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, rows.length);
  const middleStart = Math.max(2, Math.min(page - 1, pageCount - 3));
  const middleEnd = Math.min(pageCount - 1, middleStart + 2);
  const pageNumbers = pageCount <= 5
    ? Array.from({ length: pageCount }, (_, index) => index + 1)
    : [1, ...Array.from({ length: middleEnd - middleStart + 1 }, (_, index) => middleStart + index), pageCount];
  const hasHiddenPages = pageCount > pageNumbers.length;

  return <>
    <Fragment key={page}>{children(rows.slice(start, end))}</Fragment>
    {pageCount > 1 && <div className="table-pagination" role="navigation" aria-label={label}>
      <span aria-live="polite">Showing {start + 1}–{end} of {rows.length}</span>
      <div className="table-pagination-controls">
        <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}>
          <ChevronLeft size={16} aria-hidden="true" /> Previous
        </button>
        <div className="table-page-numbers">
          {pageNumbers.map((number, index) => <Fragment key={number}>
            {index > 0 && number - pageNumbers[index - 1] > 1 && <span aria-hidden="true">…</span>}
            <button type="button" aria-label={`Page ${number}`} aria-current={number === page ? "page" : undefined}
              onClick={() => setPage(number)}>{number}</button>
          </Fragment>)}
        </div>
        <button type="button" aria-label="Next page" disabled={page === pageCount} onClick={() => setPage(page + 1)}>
          Next <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      {hasHiddenPages && <form className="table-page-jump" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const target = Number(new FormData(form).get("page"));
        if (Number.isInteger(target) && target >= 1 && target <= pageCount) {
          setPage(target);
          form.reset();
        }
      }}>
        <label>Go to page <input name="page" type="number" inputMode="numeric" min={1} max={pageCount} step={1} required /></label>
        <button type="submit">Go</button>
      </form>}
    </div>}
  </>;
}
