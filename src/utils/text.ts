/**
 * Normalisation du texte : rend comparables les numéros de local et les noms
 * de services, quels que soient la casse, les accents, les tirets ou les zéros.
 */

/**
 * Met un texte en minuscules, sans accents ni ponctuation.
 *
 * @param text Texte saisi ou affiché.
 * @returns Mots séparés par une seule espace.
 * @example foldText("Salle d'étude — Été") // "salle d etude ete"
 */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Réduit un numéro de local à une clé comparable.
 *
 * @param code Numéro tel qu'affiché ou saisi.
 * @returns Lettres et chiffres en majuscules ; la lettre O placée après le secteur est lue comme un zéro.
 * @example codeKey("A-0182") // "A0182"
 * @example codeKey("c o424") // "C0424"
 */
export function codeKey(code: string): string {
  const key = code.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return key.replace(/^([A-FR])O(?=\d)/, '$10')
}

/**
 * Variante courte d'une clé : sans le zéro du rez-de-chaussée.
 *
 * @param key Clé produite par codeKey.
 * @returns Clé sans zéros après la lettre de secteur.
 * @example shortCodeKey("C0424") // "C424"
 */
export function shortCodeKey(key: string): string {
  return key.replace(/^([A-Z]+)0+(?=\d)/, '$1')
}

/**
 * Distance d'édition bornée entre deux mots (une seule faute de frappe tolérée).
 *
 * @param a Premier mot.
 * @param b Second mot.
 * @returns true si les mots diffèrent d'au plus une insertion, suppression ou substitution.
 * @example isNearlyEqual("picsine", "piscine") // true (inversion de deux lettres)
 * @example isNearlyEqual("gym", "bar") // false
 */
export function isNearlyEqual(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const restA = a.slice(i)
  const restB = b.slice(i)
  return (
    restA.slice(1) === restB.slice(1) ||
    restA.slice(1) === restB ||
    restA === restB.slice(1) ||
    (restA.length > 1 && restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2))
  )
}
