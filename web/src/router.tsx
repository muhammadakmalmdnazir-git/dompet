import { createBrowserRouter } from 'react-router'
import { RedirectIfAuthenticated, RequireAdmin, RequireAuth } from './auth/guards'
import { Layout } from './components/Layout'
import { AdminPage } from './pages/AdminPage'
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
          { element: <RequireAdmin />, children: [{ path: '/admin', element: <AdminPage /> }] },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])
