// Outils partagés par le tableau de bord, le bilan et les exports des ventes grossistes.
import { supabase } from '../supabase'

export const NOMS_MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
export const MOIS_COURT = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.']

// Nombres entiers séparés par des espaces : 13 181 539
export const fmt = (n) => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
export const fmtF = (n) => `${fmt(n)} F`
export const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null)

// Supabase ne renvoie que 1 000 lignes par appel : on lit par paquets jusqu'au bout.
// (Les fonctions SQL renvoient leurs lignes dans un ordre fixe, voir le lot 4.)
export async function rpcTout(nom, args) {
  const out = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.rpc(nom, args).range(de, de + 999)
    if (error) return { data: out.length ? out : null, error }
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return { data: out, error: null }
}

// Ordre des zones : Commune 1 à 6, puis BAMAKO, puis les régions par ordre alphabétique
const rangZone = (z) => {
  const m = (z || '').toUpperCase().match(/^COMMUNE\s*(\d+)/)
  if (m) return Number(m[1])
  if ((z || '').toUpperCase() === 'BAMAKO') return 50
  return 100
}
export const trierZones = (zones) => [...zones].sort((a, b) => rangZone(a) - rangZone(b) || a.localeCompare(b))

// Tableau croisé labo > produit × zone, quantité et valeur
export function construireTcd(lignes, metrique = 'qte') {
  const zones = trierZones([...new Set(lignes.map(r => r.zone))])
  const vide = () => ({ q: 0, v: 0, zones: {} })
  const add = (o, r) => {
    o.q += Number(r.quantite); o.v += Number(r.valeur)
    const z = (o.zones[r.zone] ||= { q: 0, v: 0 })
    z.q += Number(r.quantite); z.v += Number(r.valeur)
  }
  const labs = {}, total = vide()
  lignes.forEach(r => {
    const L = (labs[r.laboratoire] ||= { ...vide(), produits: {} })
    add(L, r); add((L.produits[r.produit] ||= vide()), r); add(total, r)
  })
  const cle = metrique === 'qte' ? 'q' : 'v'
  return { zones, labs: Object.entries(labs).sort((a, b) => b[1][cle] - a[1][cle]), total }
}

// Regroupe des lignes par une clé : { clé: { q, v, labo } }
export function grouper(lignes, cle) {
  const m = {}
  lignes.forEach(r => {
    const x = (m[r[cle]] ||= { q: 0, v: 0, labo: r.laboratoire })
    x.q += Number(r.quantite); x.v += Number(r.valeur)
  })
  return m
}