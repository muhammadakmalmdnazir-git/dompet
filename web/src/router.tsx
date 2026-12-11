import { createBrowserRouter } from 'react-router'
import { RedirectIfAuthenticated, RequireAdmin, RequireAuth } from './auth/guards'
import { Layout } from './components/Layout'
import { HistoryPage } from './pages/HistoryPage'
import { HomePage } from './pages/HomePage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ReceiptPage } from './pages/ReceiptPage'
import { RegisterPage } from './pages/RegisterPage'

// Guards are "layout routes": they render <Outlet /> (the child page) or redirect.
export const router = createBrowserRouter([
  {
    element: <RedirectIfAuthenticated />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Layout />,
        children: [
          { path: '/', element: <HomePage /> },
          { path: '/history', element: <HistoryPage /> },
          { path: '/transactions/:reference', element: <ReceiptPage /> },
          // Code splitting: these pages are downloaded only when first opened (see `lazy`),
          // so the first page load is smaller.
          { path: '/topup', lazy: async () => ({ Component: (await import('./pages/TopUpPage')).TopUpPage }) },
          { path: '/send', lazy: async () => ({ Component: (await import('./pages/SendPage')).SendPage }) },
          { path: '/withdraw', lazy: async () => ({ Component: (await import('./pages/WithdrawPage')).WithdrawPage }) },
          { path: '/pin', lazy: async () => ({ Component: (await import('./pages/PinPage')).PinPage }) },
          {
            // Admin area: RequireAdmin -> AdminLayout (title + tabs) -> the tab's page.
            element: <RequireAdmin />,
            children: [
              {
                path: '/admin',
                lazy: async () => ({ Component: (await import('./pages/admin/AdminLayout')).AdminLayout }),
                children: [
                  { index: true, lazy: async () => ({ Component: (await import('./pages/admin/AdminOverviewPage')).AdminOverviewPage }) },
                  { path: 'users', lazy: async () => ({ Component: (await import('./pages/admin/AdminUsersPage')).AdminUsersPage }) },
                  {
                    path: 'transactions',
                    lazy: async () => ({ Component: (await import('./pages/admin/AdminTransactionsPage')).AdminTransactionsPage }),
                  },
                  { path: 'audit', lazy: async () => ({ Component: (await import('./pages/admin/AdminAuditPage')).AdminAuditPage }) },
                ],
              },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])