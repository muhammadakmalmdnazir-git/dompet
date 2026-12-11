import { NavLink, Outlet } from 'react-router'

// The admin area: a title, tabs, and the current tab's page below (<Outlet />).
export function AdminLayout() {
    const tabClass = ({ isActive }: { isActive: boolean }) =>
        `border-b-2 px-1 pb-3 text-sm font-medium ${isActive ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'
        }`
    return (
        <div className="space-y-6">
            <h1 className="text-2xl font-semibold">Admin</h1>
            <nav aria-label="Admin sections" className="flex gap-6 border-b border-slate-200">
                <NavLink to="/admin" end className={tabClass}>
                    Overview
                </NavLink>
                <NavLink to="/admin/users" className={tabClass}>
                    Users
                </NavLink>
                <NavLink to="/admin/transactions" className={tabClass}>
                    Transactions
                </NavLink>
                <NavLink to="/admin/audit" className={tabClass}>
                    Audit log
                </NavLink>
            </nav>
            <Outlet />
        </div>
    )
}