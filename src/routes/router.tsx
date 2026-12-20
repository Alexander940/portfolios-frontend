import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { LoginPage } from '@/pages';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage';
import { DashboardLayout } from '@/layouts';
import { ProtectedRoute } from './ProtectedRoute';
import { PublicRoute } from './PublicRoute';

// Lazy load dashboard pages for better performance
const OverviewPage = lazy(() =>
  import('@/pages/dashboard/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const AlertsPage = lazy(() =>
  import('@/pages/dashboard/AlertsPage').then((m) => ({ default: m.AlertsPage }))
);
const StrategyTrackerPage = lazy(() =>
  import('@/pages/dashboard/StrategyTrackerPage').then((m) => ({ default: m.StrategyTrackerPage }))
);
const StrategyTrackerDetailPage = lazy(() =>
  import('@/pages/dashboard/StrategyTrackerDetailPage').then((m) => ({
    default: m.StrategyTrackerDetailPage,
  }))
);
const MarketsPage = lazy(() =>
  import('@/pages/dashboard/MarketsPage').then((m) => ({ default: m.MarketsPage }))
);
const ScreeningPage = lazy(() =>
  import('@/pages/dashboard/ScreeningPage').then((m) => ({ default: m.ScreeningPage }))
);
const PortfolioAnalysisPage = lazy(() =>
  import('@/pages/dashboard/PortfolioAnalysisPage').then((m) => ({ default: m.PortfolioAnalysisPage }))
);
const RankPage = lazy(() =>
  import('@/pages/dashboard/RankPage').then((m) => ({ default: m.RankPage }))
);
const StrategyBuilderPage = lazy(() =>
  import('@/pages/dashboard/StrategyBuilderPage').then((m) => ({ default: m.StrategyBuilderPage }))
);
const AssistantPage = lazy(() =>
  import('@/pages/dashboard/AssistantPage').then((m) => ({ default: m.AssistantPage }))
);
const BasketsPage = lazy(() =>
  import('@/pages/dashboard/BasketsPage').then((m) => ({ default: m.BasketsPage }))
);
const BasketDetailPage = lazy(() =>
  import('@/pages/dashboard/BasketDetailPage').then((m) => ({ default: m.BasketDetailPage }))
);

/**
 * Loading fallback component for lazy-loaded pages
 */
function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#1e3a5f]" />
    </div>
  );
}

/**
 * Wrap lazy component with Suspense
 */
function withSuspense(Component: React.LazyExoticComponent<React.ComponentType>) {
  return (
    <Suspense fallback={<PageLoader />}>
      <Component />
    </Suspense>
  );
}

/**
 * Application router configuration
 *
 * Route structure:
 * - /login - Public login page
 * - /reset-password - Public, outside PublicRoute: the emailed reset link
 *   (`#token=…`) has to open even with a session saved in the browser
 * - /dashboard - Protected dashboard with nested routes
 *   - /dashboard (index) - Overview page
 *   - /dashboard/alerts - Alerts management
 *   - /dashboard/strategy - Strategy tracker
 *   - /dashboard/markets - Market data
 *   - /dashboard/screening - Asset screening
 *   - /dashboard/analysis - Portfolio analysis
 *   - /dashboard/rank - Asset rankings
 *   - /dashboard/builder - Strategy builder
 *   - /dashboard/baskets - Baskets (named symbol lists) + /dashboard/baskets/:id detail
 *   - /dashboard/reports - Reports hub
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <Navigate to="/dashboard" replace />,
  },
  {
    path: '/login',
    element: (
      <PublicRoute>
        <LoginPage />
      </PublicRoute>
    ),
  },
  {
    path: '/reset-password',
    element: <ResetPasswordPage />,
  },
  {
    path: '/dashboard',
    element: (
      <ProtectedRoute>
        <DashboardLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: withSuspense(OverviewPage),
      },
      {
        path: 'assistant',
        element: withSuspense(AssistantPage),
      },
      {
        path: 'alerts',
        element: withSuspense(AlertsPage),
      },
      {
        path: 'strategy',
        element: withSuspense(StrategyTrackerPage),
      },
      {
        path: 'strategy/:strategyId',
        element: withSuspense(StrategyTrackerDetailPage),
      },
      {
        path: 'markets',
        element: withSuspense(MarketsPage),
      },
      {
        path: 'screening',
        element: withSuspense(ScreeningPage),
      },
      {
        path: 'analysis',
        element: withSuspense(PortfolioAnalysisPage),
      },
      {
        path: 'analysis/:portfolioId',
        element: withSuspense(PortfolioAnalysisPage),
      },
      {
        path: 'rank',
        element: withSuspense(RankPage),
      },
      {
        path: 'builder',
        element: withSuspense(StrategyBuilderPage),
      },
      {
        path: 'baskets',
        element: withSuspense(BasketsPage),
      },
      {
        path: 'baskets/:id',
        element: withSuspense(BasketDetailPage),
      },
    ],
  },
  // Catch-all redirect
  {
    path: '*',
    element: <Navigate to="/dashboard" replace />,
  },
]);
