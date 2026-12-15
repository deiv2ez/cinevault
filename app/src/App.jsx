import { lazy } from 'react';

// Carga diferida de páginas. Si tras un despliegue el archivo antiguo ya no existe
// (app abierta durante la actualización), recarga una vez para traer la versión nueva.
const lazyPage = (factory) => lazy(() => factory().catch((err) => {
  const key = 'cv_chunk_reload';
  if (!sessionStorage.getItem(key)) {
    sessionStorage.setItem(key, '1');
    window.location.reload();
    return new Promise(() => {});
  }
  sessionStorage.removeItem(key);
  throw err;
}));
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import { ThemeProvider } from '@/lib/ThemeContext';
import AppLayout from '@/components/layout/AppLayout';
const Dashboard = lazyPage(() => import('@/pages/Dashboard'));
const Library = lazyPage(() => import('@/pages/Library'));
const AddNew = lazyPage(() => import('@/pages/AddNew'));
const Rankings = lazyPage(() => import('@/pages/Rankings'));
const Settings = lazyPage(() => import('@/pages/Settings'));
const Oracle = lazyPage(() => import('@/pages/Oracle'));
const Radar = lazyPage(() => import('@/pages/Radar'));
const WatchPicker = lazyPage(() => import('@/pages/WatchPicker'));
const Timeline = lazyPage(() => import('@/pages/Timeline'));
const SmartCollections = lazyPage(() => import('@/pages/SmartCollections'));
const DirectorLab = lazyPage(() => import('@/pages/DirectorLab'));
const AntonEgo = lazyPage(() => import('@/pages/AntonEgo'));
const HotTakes = lazyPage(() => import('@/pages/HotTakes'));

const Watchlist = lazyPage(() => import('@/pages/Watchlist'));
const CineDNA = lazyPage(() => import('@/pages/CineDNA'));
const Social = lazyPage(() => import('@/pages/Social'));
const Explore = lazyPage(() => import('@/pages/Explore'));
const HallOfFame = lazyPage(() => import('@/pages/HallOfFame'));
import Login from '@/pages/Login';

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, isAuthenticated } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
  }

  // Si no hay sesión, mostrar la pantalla de acceso (Supabase).
  if (!isAuthenticated) {
    return <Login />;
  }

  // Render the main app
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/library" element={<Library />} />
        <Route path="/add" element={<AddNew />} />
        <Route path="/rankings" element={<Rankings />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/oracle" element={<Oracle />} />
        <Route path="/radar" element={<Radar />} />
        <Route path="/picker" element={<WatchPicker />} />
        <Route path="/timeline" element={<Timeline />} />
        <Route path="/collections" element={<SmartCollections />} />
        <Route path="/lab" element={<DirectorLab />} />
        <Route path="/hall-of-fame" element={<HallOfFame />} />
        <Route path="/critic" element={<AntonEgo />} />
        <Route path="/hot-takes" element={<HotTakes />} />
        <Route path="/dna" element={<CineDNA />} />
        <Route path="/social" element={<Social />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/watchlist" element={<Watchlist />} />
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {

  return (
    <AuthProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router>
            <AuthenticatedApp />
          </Router>
          <Toaster />
        </QueryClientProvider>
      </ThemeProvider>
    </AuthProvider>
  )
}

export default App