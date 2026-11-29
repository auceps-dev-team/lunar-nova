import React from 'react';

/**
 * Interrupteur accessible (role="switch"), au style de ceux des Réglages
 * (src/pages/Settings.jsx). `petit` pour les menus déroulants.
 */
const Interrupteur = ({ actif, onChange, disabled = false, label, petit = false }) => (
    <button
        type="button"
        role="switch"
        aria-checked={actif}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!actif)}
        className={`relative inline-flex ${petit ? 'h-5 w-9' : 'h-6 w-11'} shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${actif ? 'bg-primary' : 'bg-gray-200 dark:bg-gray-600'}`}
    >
        <span
            aria-hidden="true"
            className={`pointer-events-none inline-block ${petit ? 'h-4 w-4' : 'h-5 w-5'} transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${actif ? (petit ? 'translate-x-4' : 'translate-x-5') : 'translate-x-0'}`}
        />
    </button>
);

export default Interrupteur;
