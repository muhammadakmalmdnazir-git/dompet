import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div>
        <p className="text-5xl font-bold text-slate-300">404</p>
        <p className="mt-2 text-slate-600">This page doesn't exist.</p>
        <Link to="/" className="mt-4 inline-block font-semibold text-brand-700 hover:underline">
          Go home
        </Link>
      </div>
    </div>
  )
}
