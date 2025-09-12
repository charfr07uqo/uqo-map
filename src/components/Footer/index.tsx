import React from 'react';
import './Footer.css';

interface FooterProps {
  logs: string[];
}

const Footer: React.FC<FooterProps> = ({ logs }) => {
  return (
    <footer className="app-footer">
      <h3 className="footer-title">Journal d'Activité</h3>
      <ul className="log-list">
        {logs.length > 0 ? (
          logs.map((log, index) => (
            <li key={index} className="log-item">{log}</li>
          ))
        ) : (
          <li className="log-item" style={{ color: '#7f8c8d' }}>Aucune action récente.</li>
        )}
      </ul>
    </footer>
  );
};

export default Footer;