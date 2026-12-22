import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { Layout } from './Layout';
import { NewProspectPage } from './pages/NewProspectPage';
import { ProspectDetailPage } from './pages/ProspectDetailPage';
import { ProspectsPage } from './pages/ProspectsPage';
import './styles.css';

const router = createBrowserRouter([
	{
		path: '/',
		element: <Layout />,
		children: [
			{ index: true, element: <Navigate to="/prospects" replace /> },
			{ path: 'prospects', element: <ProspectsPage /> },
			{ path: 'prospects/new', element: <NewProspectPage /> },
			{ path: 'prospects/:id', element: <ProspectDetailPage /> },
			{ path: '*', element: <Navigate to="/prospects" replace /> },
		],
	},
]);

createRoot(document.getElementById('root')!).render(
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>,
);
