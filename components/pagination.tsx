"use client"

import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

export const PAGE_SIZE = 8

export type Paged = { page: number; pages: number; total: number; from: number; to: number; setPage: (n: number) => void }

/**
 * Splits a list into pages of 8 (change PAGE_SIZE to change it everywhere).
 * Goes back to page 1 whenever `resetKey` changes (a new search or filter), and never stays on a page that
 * no longer exists when the live refresh removes rows.
 */
export function usePaged<T>(items: T[], resetKey = "", size = PAGE_SIZE): Paged & { rows: T[] } {
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(items.length / size))
  useEffect(() => { setPage(1) }, [resetKey])
  const current = Math.min(page, pages)
  const start = (current - 1) * size
  return { rows: items.slice(start, start + size), page: current, pages, total: items.length, from: items.length ? start + 1 : 0, to: Math.min(start + size, items.length), setPage }
}

/** "Showing 1–8 of 23 users", plus Previous / Next once there is more than one page. */
export function Pager({ paged, noun = "records" }: { paged: Paged; noun?: string }) {
  const { page, pages, total, from, to, setPage } = paged
  return (
    <div className="pt-foot" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
      <span>{total === 0 ? `No ${noun}` : `Showing ${from}–${to} of ${total} ${noun}`}</span>
      {pages > 1 && (
        <nav aria-label="Pagination" style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button type="button" className="pt-btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} />Previous</button>
          <span aria-live="polite">Page {page} of {pages}</span>
          <button type="button" className="pt-btn sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next<ChevronRight size={16} /></button>
        </nav>
      )}
    </div>
  )
}
