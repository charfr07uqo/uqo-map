import { useState, useEffect } from 'react';

/**
 * Custom hook to fetch an image and provide its URL as a blob.
 * This avoids issues with relative paths in image sources.
 * @param imageUrl The original URL of the image to load.
 * @returns An object containing the blobUrl, isLoading state, and any error.
 */
export const useBlobImageLoader = (imageUrl: string | null) => {
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // If there's no URL, reset the state.
    if (!imageUrl) {
      setBlobUrl('');
      return;
    }

    let objectUrl: string | null = null;
    const controller = new AbortController();
    const signal = controller.signal;

    const loadImage = async () => {
      setIsLoading(true);
      setError(null);
      setBlobUrl('');

      try {
        const response = await fetch(imageUrl, { signal });

        if (!response.ok) {
          throw new Error(`Erreur HTTP: ${response.status} ${response.statusText}`);
        }

        const blob = await response.blob();
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      } catch (err: any) {
        // Don't set error state if the fetch was aborted
        if (err.name !== 'AbortError') {
            console.error("Impossible de charger l'image:", err);
            setError(err.message);
        }
      } finally {
        setIsLoading(false);
      }
    };

    loadImage();

    // Cleanup function to abort fetch and revoke the blob URL
    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [imageUrl]);

  return { blobUrl, isLoading, error };
};
