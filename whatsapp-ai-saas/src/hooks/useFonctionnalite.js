import useAppStore from '../store';
import { estActive } from '../utils/fonctionnalites';

/**
 * État d'une fonctionnalité, lu dans le backend (Marketplace, ticket #30).
 *
 * - true : active (le noyau l'est toujours) ;
 * - false : éteinte ;
 * - null : pas encore connue, le temps que le backend réponde au démarrage.
 *
 * Un appel au backend n'est fait que sur `true`. Un élément d'interface qui
 * ne charge rien peut s'afficher sur `null` et disparaître sur `false`.
 * @param {string} id
 * @returns {boolean|null}
 */
export default function useFonctionnalite(id) {
    return useAppStore((state) => estActive(state.fonctionnalites, id));
}
