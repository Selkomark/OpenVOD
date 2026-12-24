import React from 'react'
import ReactDOM from 'react-dom/client'
import { createBrowserRouter, redirect } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import App from './App.tsx'
import { LibraryPage } from './pages/LibraryPage.tsx'
import { NotFound } from './pages/NotFound.tsx'
import { UploadPage } from './pages/UploadPage.tsx'
import { VideoPage } from './pages/VideoPage.tsx'
import './index.css'

const router = createBrowserRouter([
  {
    element: <App />,
    children: [
      {
        // The upload opens over the library
        element: <LibraryPage />,
        children: [
          {
            index: true,
            // The address that videos had before
            loader: ({ request }) => {
              const id = new URL(request.url).searchParams.get('v');
              return id ? redirect(`/video/${encodeURIComponent(id)}`) : null;
            },
            HydrateFallback: () => null,
          },
          { path: 'upload', element: <UploadPage /> },
        ],
      },
      { path: 'video/:id', element: <VideoPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
)
