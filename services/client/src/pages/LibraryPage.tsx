import { useEffect } from 'react';
import { Outlet } from 'react-router';
import { useShared } from '../App';
import { VideoGallery } from '../components/VideoGallery';
import { usePageTitle } from './usePageTitle';

export function LibraryPage() {
  const shared = useShared();
  const { videos, refreshVideos } = shared;
  usePageTitle();
  useEffect(refreshVideos, [refreshVideos]);

  return (
    <>
      <div className="w-full">
        <VideoGallery videos={videos} />
      </div>
      <Outlet context={shared} />
    </>
  );
}
