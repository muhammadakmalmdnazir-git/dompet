import { Button } from './ui'

interface PageInfo {
    page: number
    totalPages: number
    total: number
}

// noun = [singular, plural], e.g. ['user', 'users'] -> "1 user" / "4 users"
export function Pagination({ info, onPage, noun }: { info: PageInfo; onPage: (page: number) => void; noun: [string, string] }) {
    if (info.total === 0) return null
    return (
        <nav aria-label="Pagination" className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
            <p className="text-sm text-slate-600">
                Page {info.page} of {info.totalPages} · {info.total} {info.total === 1 ? noun[0] : noun[1]}
            </p>
            <div className="flex gap-2">
                <Button variant="secondary" disabled={info.page <= 1} onClick={() => onPage(info.page - 1)}>
                    Previous
                </Button>
                <Button variant="secondary" disabled={info.page >= info.totalPages} onClick={() => onPage(info.page + 1)}>
                    Next
                </Button>
            </div>
        </nav>
    )
}