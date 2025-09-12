import React, { useState, useEffect, useMemo } from 'react';
import './DebugPanel.css';

interface DebugPanelProps {
  imageUrl: string;
  viewBox: { x: number, y: number, width: number, height: number } | null;
}

const DebugPanel: React.FC<DebugPanelProps> = ({ imageUrl, viewBox }) => {
  const [blobUrl, setBlobUrl] = useState('');
  const [fetchError, setFetchError] = useState('');

  const absoluteUrl = useMemo(() => {
    // If imageUrl is not a valid string for URL constructor, this will throw.
    // Let's guard against it.
    if (!imageUrl) return '';
    try {
      return new URL(imageUrl, window.location.href).href;
    } catch (e) {
      console.error(`Could not create absolute URL from "${imageUrl}"`, e);
      return ''; // Return empty string to avoid crash and indicate failure
    }
  }, [imageUrl]);

  useEffect(() => {
    // Reset state on imageUrl change
    setFetchError('');
    setBlobUrl('');
    let objectUrl: string | null = null;

    if (!imageUrl) {
      setFetchError("URL de l'image non fournie.");
      return;
    }

    fetch(imageUrl)
      .then(res => {
        if (!res.ok) {
          throw new Error(`HTTP error! status: ${res.status}`);
        }
        return res.blob();
      })
      .then(blob => {
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch(err => {
        console.error("Failed to fetch image for debug panel:", err);
        setFetchError(err.message);
      });

    // Cleanup function
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [imageUrl]);

  return (
    <div className="debug-panel">
      <h3>Techniques d'Affichage d'Image</h3>
      <p className="debug-info">URL de l'image: <code>{imageUrl || "N/A"}</code></p>
      
      <div className="debug-technique">
        <h4>1. Balise <code>&lt;img&gt;</code> standard (chemin relatif)</h4>
        {imageUrl ? (
          <img src={imageUrl} alt={`Échec du chargement de ${imageUrl}`} />
        ) : <p className="error-message">URL de l'image manquante.</p>}
      </div>

      <div className="debug-technique">
        <h4>2. CSS <code>background-image</code></h4>
        {imageUrl ? (
          <div className="debug-bg-image" style={{ backgroundImage: `url('${imageUrl}')` }}>
            <span className="sr-only">Image de fond</span>
          </div>
        ) : <p className="error-message">URL de l'image manquante.</p>}
      </div>

      <div className="debug-technique">
        <h4>3. SVG <code>&lt;image&gt;</code> simple</h4>
        {viewBox ? (
          imageUrl ? (
            <svg width="100%" height="200" viewBox={`0 0 ${viewBox.width} ${viewBox.height}`} className="debug-svg">
              <rect x="0" y="0" width={viewBox.width} height={viewBox.height} fill="#f0f0f0" />
              <image href={imageUrl} x="0" y="0" width={viewBox.width} height={viewBox.height} />
              <text x={viewBox.width / 2} y={viewBox.height / 2} fill="#666" textAnchor="middle" dominantBaseline="middle" fontSize="20">Si vous voyez ce texte, l'image n'a pas chargé.</text>
            </svg>
          ) : <p className="error-message">URL de l'image manquante.</p>
        ) : <p>ViewBox non disponible.</p>}
      </div>

      <div className="debug-technique">
        <h4>4. Balise <code>&lt;img&gt;</code> (chemin absolu)</h4>
        {absoluteUrl ? (
          <>
            <p className="debug-info"><code>{absoluteUrl}</code></p>
            <img src={absoluteUrl} alt={`Échec du chargement de ${absoluteUrl}`} />
          </>
        ) : (
          <p className="error-message">Impossible de générer l'URL absolue pour <code>{imageUrl || "N/A"}</code>.</p>
        )}
      </div>
      
      <div className="debug-technique">
        <h4>5. Image via <code>fetch</code> et Blob URL</h4>
        {fetchError && <p className="error-message">Erreur de fetch: {fetchError}</p>}
        {blobUrl ? <img src={blobUrl} alt="Image chargée via Blob URL" /> : !fetchError && imageUrl && <p>Chargement...</p>}
        {!imageUrl && !fetchError && <p className="error-message">URL de l'image manquante.</p>}
      </div>
    </div>
  );
};

export default DebugPanel;