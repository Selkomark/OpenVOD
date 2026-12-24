import React from 'react'
import ReactDOM from 'react-dom/client'
import { createBrowserRouter, redirect } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { App } from './App.tsx'
import { EditPage } from './pages/EditPage.tsx'
import { HomePage } from './pages/HomePage.tsx'
import { NotFound } from './pages/NotFound.tsx'
import { PlaylistPage } from './pages/PlaylistPage.tsx'
import { SettingsPage } from './pages/SettingsPage.tsx'
import { TrashPage } from './pages/TrashPage.tsx'
import { UploadPage } from './pages/UploadPage.tsx'
import { VideosPage } from './pages/VideosPage.tsx'
import { WatchPage } from './pages/WatchPage.tsx'
import { MessagesProvider } from './ui/Messages.tsx'
import './index.css'

const router = createBrowserRouter([
  {
    element: <MessagesProvider><App /></MessagesProvider>,
    children: [
      {
        index: true,
        // The address that videos had before
        loader: ({ request }) => {
          const id = new URL(request.url).searchParams.get('v');
          return id ? redirect(`/video/${encodeURIComponent(id)}`) : null;
        },
        element: <HomePage />,
        HydrateFallback: () => null,
      },
      { path: 'videos', element: <VideosPage /> },
      { path: 'trash', element: <TrashPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'upload', element: <UploadPage /> },
      { path: 'video/:id', element: <WatchPage /> },
      { path: 'video/:id/edit', element: <EditPage /> },
      { path: 'playlist/:id', element: <PlaylistPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
)
