import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AdminRoute, ProtectedRoute } from '../components/auth/index.ts'
import { AppLayout } from '../layouts/AppLayout.tsx'
import {
  AdminPage,
  AnalysisDetailPage,
  AnalysisPage,
  AuthPage,
  DashboardPage,
  HistoryPage,
  LandingPage,
  NotFoundPage,
  ScenarioBuilderPage,
  ScenarioDetailPage,
  ScenariosPage,
} from '../pages/index.ts'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <LandingPage />,
  },
  {
    path: '/landing',
    element: <Navigate to="/" replace />,
  },
  {
    path: '/login',
    element: <AuthPage mode="login" />,
  },
  {
    path: '/register',
    element: <AuthPage mode="register" />,
  },
  {
    path: '/forgot-password',
    element: <AuthPage mode="forgot-password" />,
  },
  {
    path: '/reset-password',
    element: <AuthPage mode="reset-password" />,
  },
  {
    path: '/reset-password/:token',
    element: <AuthPage mode="reset-password" />,
  },
  {
    path: '/',
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            path: 'dashboard',
            element: <DashboardPage />,
          },
          {
            path: 'builder',
            element: <ScenarioBuilderPage />,
          },
          {
            path: 'scenarios/new',
            element: <ScenarioBuilderPage />,
          },
          {
            path: 'scenarios/builder',
            element: <ScenarioBuilderPage />,
          },
          {
            path: 'scenarios',
            element: <ScenariosPage />,
          },
          {
            path: 'scenarios/:id',
            element: <ScenarioDetailPage />,
          },
          {
            path: 'scenarios/:id/edit',
            element: <ScenarioBuilderPage />,
          },
          {
            path: 'scenarios/:id/rebuild',
            element: <ScenarioBuilderPage />,
          },
          {
            path: 'analysis',
            element: <AnalysisPage />,
          },
          {
            path: 'analysis/:id',
            element: <AnalysisDetailPage />,
          },
          {
            path: 'history',
            element: <HistoryPage />,
          },
          {
            element: <AdminRoute />,
            children: [
              {
                path: 'admin',
                element: <AdminPage />,
              },
            ],
          },
          {
            path: '*',
            element: <NotFoundPage />,
          },
        ],
      },
    ],
  },
])
