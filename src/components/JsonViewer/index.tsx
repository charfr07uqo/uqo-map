import React, { useState } from 'react';
import './JsonViewer.css';

interface JsonViewerProps {
  data: Record<string, any> | null;
}

const JsonViewer: React.FC<JsonViewerProps> = ({ data }) => {
  const [copyButtonText, setCopyButtonText] = useState('Copier le JSON');
  const jsonData = JSON.stringify(data, null, 2);

  const handleCopy = () => {
    navigator.clipboard.writeText(jsonData).then(() => {
        setCopyButtonText('Copié !');
        setTimeout(() => setCopyButtonText('Copier le JSON'), 2000);
    }).catch(err => {
        console.error("Impossible de copier le texte : ", err);
        setCopyButtonText('Erreur');
    });
  };

  return (
    <div className="json-viewer-container">
        <h2>Données du Plan (JSON)</h2>
        <textarea
            className="json-viewer-textarea"
            value={jsonData}
            readOnly
            aria-label="Données JSON du plan"
        />
        <div className="json-viewer-controls">
            <button className="copy-button" onClick={handleCopy}>
                {copyButtonText}
            </button>
        </div>
    </div>
  );
};

export default JsonViewer;