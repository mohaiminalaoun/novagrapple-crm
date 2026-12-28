import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, redirect } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { getCurrentUser } from './api/auth';
import { Layout } from './Layout';
import { AiAccessPage } from './pages/AiAccessPage';
import { ExportPage } from './pages/ExportPage';
import { GymDetailPage } from './pages/GymDetailPage';
import { GymsPage } from './pages/GymsPage';
import { LoginPage } from './pages/LoginPage';
import { NewProspectPage } from './pages/NewProspectPage';
import { ProspectDetailPage } from './pages/ProspectDetailPage';
import { ProspectsPage } from './pages/ProspectsPage';
import './palette.css';
import './styles.css';

async function requireUser() {
	const user = await getCurrentUser();
	if (!user) {
		throw redirect('/login');
	}
	return user;
}

async function redirectIfLoggedIn() {
	// The form must still render when the API is down.
	const user = await getCurrentUser().catch(() => null);
	return user ? redirect('/prospects') : null;
}

const loading = <p className="status">Loading...</p>;

const router = createBrowserRouter([
	{
		path: '/login',
		element: <LoginPage />,
		loader: redirectIfLoggedIn,
		hydrateFallbackElement: loading,
	},
	{
		path: '/',
		element: <Layout />,
		loader: requireUser,
		hydrateFallbackElement: loading,
		errorElement: <p className="status">Could not reach the server. Reload to try again.</p>,
		children: [
			{ index: true, element: <Navigate to="/prospects" replace /> },
			{ path: 'prospects', element: <ProspectsPage /> },
			{ path: 'prospects/new', element: <NewProspectPage /> },
			{ path: 'prospects/:id', element: <ProspectDetailPage /> },
			{ path: 'gyms', element: <GymsPage /> },
			{ path: 'gyms/:id', element: <GymDetailPage /> },
			{ path: 'export', element: <ExportPage /> },
			{ path: 'ai-access', element: <AiAccessPage /> },
			{ path: '*', element: <Navigate to="/prospects" replace /> },
		],
	},
]);

createRoot(document.getElementById('root')!).render(
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>,
);
