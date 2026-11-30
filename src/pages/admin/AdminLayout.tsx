import { Link, Navigate, Outlet } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { BrandBadge, FullPageSpinner, Logo } from '../../components/ui';

export default function AdminLayout() {
  const { session, isAdmin, loading, signOut } = useAuth();

  if (loading) return <FullPageSpinner />;
  if (!session) return <Navigate to="/admin/login" replace />;

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <Logo light />
        <div className="card mt-6 p-6">
          <h1 className="text-lg font-bold">Administrator access required</h1>
          <p className="mt-2 text-sm text-navy-800">
            You are signed in as <strong>{session.user.email}</strong>, but this account does not have the admin role.
            Ask an existing administrator to promote it (see the README).
          </p>
          <button className="btn-secondary mt-4" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-glow/25 bg-navy-950/60 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/admin" className="flex items-center gap-3">
            <Logo light />
          </Link>
          <div className="flex items-center gap-3">
            <BrandBadge className="hidden h-7 sm:block" />
            <span className="hidden text-sm text-sky-200 md:inline">{session.user.email}</span>
            <button className="btn-secondary btn-sm" onClick={() => void signOut()}>
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <div className="glow-panel p-4 sm:p-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
