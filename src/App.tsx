import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { isConfigured } from './lib/supabase';
import { BrandLockup } from './components/ui';
import AdminLayout from './pages/admin/AdminLayout';
import LoginPage from './pages/admin/LoginPage';
import EventsPage from './pages/admin/EventsPage';
import EventDetailPage from './pages/admin/EventDetailPage';
import PresentationPage from './pages/PresentationPage';
import VotePage from './pages/VotePage';

function ConfigMissing() {
  return (
    <div className="mx-auto max-w-xl p-8">
      <BrandLockup />
      <div className="card mt-6 p-6">
        <h1 className="text-lg font-bold">Supabase is not configured</h1>
        <p className="mt-2 text-sm text-navy-800">
          Set <code className="rounded bg-white px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-white px-1">VITE_SUPABASE_ANON_KEY</code> (see <code>.env.example</code> and the README), then rebuild.
        </p>
      </div>
    </div>
  );
}

function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="px-5 py-4 sm:px-8 sm:py-5">
        <BrandLockup />
      </header>
      <div className="flex flex-1 items-center justify-center p-5 pb-16">
      <div className="glow-panel flex w-full max-w-3xl flex-col items-center px-6 py-14 text-center text-white sm:px-12">
        <h1 className="max-w-2xl text-4xl font-extrabold leading-tight sm:text-5xl">
          Real-time <span className="text-gold-gradient italic">audience polling</span> for your events
        </h1>
        <p className="mt-4 max-w-xl text-sky-100">
          Scan the event QR code to join and vote. Organizers can sign in to run polls and present live results.
        </p>
        <Link to="/admin" className="btn-primary mt-8 px-6 py-3 text-base">
          Organizer sign in
        </Link>
      </div>
      </div>
    </div>
  );
}

export default function App() {
  if (!isConfigured) return <ConfigMissing />;
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/e/:eventId" element={<VotePage />} />
      <Route path="/admin/login" element={<LoginPage />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<EventsPage />} />
        <Route path="events/:eventId" element={<EventDetailPage />} />
      </Route>
      <Route path="/present/:eventId" element={<PresentationPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
