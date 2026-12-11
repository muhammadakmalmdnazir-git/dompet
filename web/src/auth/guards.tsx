import { Navigate, Outlet, useLocation } from 'react-router'
import { Button, Spinner } from '../components/ui'
import { getSignOutReason } from './token'
import { useAuth } from './useAuth'

// Wrap routes that need a logged-in user. Not logged in -> /login.
// We remember the page (incl. ?filters) so login can return there — except after a deliberate
// "Log out": then the next person to log in should start fresh on Home.
export function RequireAuth() {
  const { status, retry } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <FullPageSpinner />
  if (status === 'unavailable') return <ServerUnavailable onRetry={retry} />
  if (status === 'anonymous') {
    const reason = getSignOutReason()
    const state = reason === 'logout' ? null : { from: location.pathname + location.search, expired: reason === 'expired' }
    return <Navigate to="/login" replace state={state} />
  }
  return <Outlet />
}

// Admin-only routes. (The API checks too — this only hides pages a user can't use.)
export function RequireAdmin() {
  const { user } = useAuth()
  if (user?.role !== 'ADMIN') return <Navigate to="/" replace />
  return <Outlet />
}

// Login/register pages: already logged in -> go home.
export function RedirectIfAuthenticated() {
  const { status } = useAuth()
  if (status === 'loading') return <FullPageSpinner />
  if (status === 'authenticated') return <Navigate to="/" replace />
  return <Outlet />
}

function FullPageSpinner() {
  return (
    <div className="grid min-h-screen place-items-center">
      <Spinner />
    </div>
  )
}

// Shown when we have a token but the API can't be reached. Keeps the user "logged in".
function ServerUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="grid min-h-screen place-items-center px-4 text-center">
      <div className="space-y-4">
        <p className="text-2xl font-semibold">Can't reach Dompet</p>
        <p className="text-slate-600">Cannot reach the server. Is the API running? Check your connection and try again.</p>
        <Button onClick={onRetry}>Try again</Button>
      </div>
    </div>
  )
}
