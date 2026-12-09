import { useState, useEffect, useMemo, Fragment } from 'react'
import * as XLSX from 'xlsx'
import { supabase } from '../supabase'

// =============================================================================
// Tableau de bord des ventes grossistes — Manager et Country Manager
// Données : totaux par mois, labo, produit et zone, calculés par le serveur
// (fonction mt_ventes_agence, script lot 3). Aucun nom de client n'arrive ici.
// =============================================================================

const NOMS_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const libMois = (m) => { const [y, mm] = m.split('-'); return `${NOMS_MOIS[Number(mm) - 1]} ${y}` }
const moisPrecedent = (m) => { const [y, mm] = m.split('-').map(Number); return mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}` }
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('fr-FR')
const fmtF = (n) => {
  const v = Number(n) || 0
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M F`
  return `${fmt(v)} F`
}
const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null)

// Communes de Bamako d'abord, puis Bamako, puis les autres zones par ordre alphabétique
const rangZone = (z) => {
  const m = (z || '').toUpperCase().match(/^COMMUNE\s*(\d+)/)
  if (m) return Number(m[1])
  if ((z || '').toUpperCase() === 'BAMAKO') return 50
  return 100
}
const trierZones = (zones) => [...zones].sort((a, b) => rangZone(a) - rangZone(b) || a.localeCompare(b))

const card = 'bg-white rounded-2xl border border-[#E1E7EC]'
const GREEN = '#087F5B'

function Evolution({ v }) {
  if (v === null || v === undefined) return null
  const up = v >= 0
  return (
    <span className={`text-xs font-bold ${up ? 'text-[#15803D]' : 'text-[#DC2626]'}`}>
      <i className={`ti ${up ? 'ti-trending-up' : 'ti-trending-down'}`}></i> {up ? '+' : ''}{v} %
    </span>
  )
}

function Kpi({ label, value, evo, icon, tone }) {
  return (
    <div className={`${card} p-4`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-[#5B6B85] font-semibold">{label}</p>
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-[17px] ${tone}`}><i className={`ti ${icon}`}></i></span>
      </div>
      <p className="text-[26px] font-extrabold text-[#172B4D] leading-tight mt-1.5">{value}</p>
      <div className="mt-1 min-h-4 leading-tight">{evo !== undefined && <><Evolution v={evo} /> {evo !== null && <span className="text-xs text-[#5B6B85]">vs mois préc.</span>}</>}</div>
    </div>
  )
}

// Barres horizontales : ventes par zone
function BarresZones({ data, metrique }) {
  const max = Math.max(...data.map(d => d.v), 1)
  const total = data.reduce((s, d) => s + d.v, 0) || 1
  return (
    <div className="flex flex-col gap-2">
      {data.map((d, i) => (
        <div key={d.zone} className="grid grid-cols-[110px_1fr_auto] sm:grid-cols-[140px_1fr_auto] items-center gap-3">
          <span className="text-sm text-[#172B4D] font-medium truncate" title={d.zone}>{d.zone}</span>
          <div className="h-6 bg-[#F0F2F5] rounded-md overflow-hidden">
            <div className="h-6 rounded-md transition-all" style={{ width: `${(d.v / max) * 100}%`, background: i === 0 ? GREEN : '#5FB89B' }} />
          </div>
          <span className="text-sm text-[#172B4D] font-bold whitespace-nowrap w-[118px] text-right">
            {metrique === 'qte' ? fmt(d.v) : fmtF(d.v)} <span className="text-xs text-[#5B6B85] font-medium">{Math.round((d.v / total) * 100)} %</span>
          </span>
        </div>
      ))}
    </div>
  )
}

// Colonnes verticales : évolution sur l'année
function ColonnesMois({ annee, parMois, metrique, moisChoisi, onChoisir }) {
  const vals = Array.from({ length: 12 }, (_, i) => parMois[`${annee}-${String(i + 1).padStart(2, '0')}`] || 0)
  const max = Math.max(...vals, 1)
  return (
    <div>
      <div className="flex items-end gap-1.5 sm:gap-2 h-44">
        {vals.map((v, i) => {
          const m = `${annee}-${String(i + 1).padStart(2, '0')}`
          const actif = m === moisChoisi
          return (
            <button key={m} onClick={() => v && onChoisir(m)} disabled={!v} title={`${libMois(m)} : ${metrique === 'qte' ? fmt(v) + ' boîtes' : fmtF(v)}`}
              className="flex-1 h-full flex flex-col justify-end items-center gap-1 group">
              {v > 0 && <span className={`text-[10px] font-bold ${actif ? 'text-[#087F5B]' : 'text-[#5B6B85]'} hidden sm:block`}>{metrique === 'qte' ? fmt(v) : fmtF(v).replace(' F', '')}</span>}
              <div className={`w-full rounded-t-md transition-all ${v ? 'group-hover:opacity-80' : ''}`}
                style={{ height: `${Math.max((v / max) * 100, v ? 2 : 0)}%`, background: actif ? GREEN : '#B9DFD1' }} />
            </button>
          )
        })}
      </div>
      <div className="flex gap-1.5 sm:gap-2 mt-1.5 border-t border-[#E1E7EC] pt-1.5">
        {COURTS.map((c, i) => <span key={c} className="flex-1 text-center text-[10px] sm:text-xs text-[#5B6B85]">{c.replace('.', '')}</span>)}
      </div>
    </div>
  )
}

export default function TableauVentes({ profile }) {
  const [moisDispo, setMoisDispo] = useState(null)
  const [rows, setRows] = useState([])
  const [annee, setAnnee] = useState(null)
  const [mois, setMois] = useState(null)              // « 2025-10 » ou 'annee'
  const [metrique, setMetrique] = useState('qte')     // 'qte' | 'val'
  const [labo, setLabo] = useState('')
  const [ouverts, setOuverts] = useState({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.rpc('mt_ventes_mois').then(({ data, error }) => {
      if (error) console.error(error)
      const d = data || []
      setMoisDispo(d)
      if (d.length) {
        const dernier = d.at(-1).mois
        setAnnee(Number(dernier.slice(0, 4))); setMois(dernier)
      } else setLoading(false)
    })
  }, [])

  // Une année + le mois de décembre précédent (pour comparer janvier)
  useEffect(() => {
    if (!annee) return
    setLoading(true)
    supabase.rpc('mt_ventes_agence', { p_debut: `${annee - 1}-12-01`, p_fin: `${annee}-12-31` })
      .then(({ data, error }) => { if (error) console.error(error); setRows(data || []); setLoading(false) })
  }, [annee])

  const v = (r) => (metrique === 'qte' ? Number(r.quantite) : Number(r.valeur))
  const annees = useMemo(() => [...new Set((moisDispo || []).map(m => Number(m.mois.slice(0, 4))))].sort(), [moisDispo])
  const labos = useMemo(() => [...new Set(rows.map(r => r.laboratoire))].sort(), [rows])

  const dansPeriode = (r, m) => (m === 'annee' ? r.mois.startsWith(String(annee)) : r.mois === m)
  const filtre = (r) => !labo || r.laboratoire === labo
  const courant = useMemo(() => rows.filter(r => filtre(r) && dansPeriode(r, mois)), [rows, mois, labo, annee])
  const precedent = useMemo(() => (mois && mois !== 'annee' ? rows.filter(r => filtre(r) && r.mois === moisPrecedent(mois)) : []), [rows, mois, labo])

  const somme = (list, key) => list.reduce((s, r) => s + Number(r[key]), 0)
  const groupe = (list, key) => {
    const m = {}
    list.forEach(r => { m[r[key]] = (m[r[key]] || 0) + v(r) })
    return m
  }

  const stats = useMemo(() => {
    const qte = somme(courant, 'quantite'), val = somme(courant, 'valeur')
    const qteP = somme(precedent, 'quantite'), valP = somme(precedent, 'valeur')
    const parZone = groupe(courant, 'zone')
    const parProduit = groupe(courant, 'produit')
    const parLabo = groupe(courant, 'laboratoire')
    const parLaboP = groupe(precedent, 'laboratoire')
    const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]
    const produitTop = top(parProduit)
    const laboTop = top(parLabo)
    // Plus forte progression : labos déjà présents le mois précédent, avec une base significative
    const seuil = metrique === 'qte' ? 20 : 50000
    const progressions = Object.entries(parLabo)
      .filter(([l]) => (parLaboP[l] || 0) >= seuil)
      .map(([l, x]) => [l, x, pct(x, parLaboP[l])])
      .sort((a, b) => b[2] - a[2])
    const zonesProduitTop = produitTop
      ? Object.entries(groupe(courant.filter(r => r.produit === produitTop[0]), 'zone')).sort((a, b) => b[1] - a[1])[0]
      : null
    return {
      qte, val, evoQte: precedent.length ? pct(qte, qteP) : null, evoVal: precedent.length ? pct(val, valP) : null,
      nbProduits: Object.keys(parProduit).length, nbZones: Object.keys(parZone).length,
      zones: Object.entries(parZone).map(([zone, x]) => ({ zone, v: x })).sort((a, b) => b.v - a.v),
      produitTop, laboProduitTop: produitTop && courant.find(r => r.produit === produitTop[0])?.laboratoire, zonesProduitTop,
      laboTop, partLaboTop: laboTop ? Math.round((laboTop[1] / (Object.values(parLabo).reduce((s, x) => s + x, 0) || 1)) * 100) : 0,
      progression: progressions[0] || null,
    }
  }, [courant, precedent, metrique])

  const parMois = useMemo(() => {
    const o = {}
    rows.filter(filtre).forEach(r => { o[r.mois] = (o[r.mois] || 0) + v(r) })
    return o
  }, [rows, labo, metrique])

  // Tableau croisé labo > produit × zone, quantité ET valeur
  const tcd = useMemo(() => {
    const zones = trierZones([...new Set(courant.map(r => r.zone))])
    const vide = () => ({ q: 0, v: 0, zones: {} })
    const add = (o, r) => {
      o.q += Number(r.quantite); o.v += Number(r.valeur)
      const z = (o.zones[r.zone] ||= { q: 0, v: 0 })
      z.q += Number(r.quantite); z.v += Number(r.valeur)
    }
    const labs = {}, total = vide()
    courant.forEach(r => {
      const L = (labs[r.laboratoire] ||= { ...vide(), produits: {} })
      add(L, r); add((L.produits[r.produit] ||= vide()), r); add(total, r)
    })
    const cle = metrique === 'qte' ? 'q' : 'v'
    return { zones, labs: Object.entries(labs).sort((a, b) => b[1][cle] - a[1][cle]), total }
  }, [courant, metrique])

  const periodeLib = mois === 'annee' ? `année ${annee}` : mois ? libMois(mois) : ''

  // ---------- Détail par pharmacie (chargé à la demande) ----------
  const [detail, setDetail] = useState(null)        // lignes de l'année affichée
  const [chargeDetail, setChargeDetail] = useState(false)
  const [rech, setRech] = useState('')
  const [zoneDetail, setZoneDetail] = useState('')
  const [voirDetail, setVoirDetail] = useState(false)
  useEffect(() => { setDetail(null) }, [annee])
  const chargerDetail = async () => {
    if (detail) return detail
    setChargeDetail(true)
    const { data, error } = await supabase.rpc('mt_ventes_detail', { p_debut: `${annee}-01-01`, p_fin: `${annee}-12-31` })
    setChargeDetail(false)
    if (error) { alert('Détail indisponible : ' + error.message); return null }
    setDetail(data || []); return data || []
  }
  const detailPeriode = useMemo(() => (detail || []).filter(r => filtre(r) && dansPeriode(r, mois)), [detail, mois, labo])
  const detailFiltre = useMemo(() => {
    const q = (rech || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    return detailPeriode
      .filter(r => !zoneDetail || r.zone === zoneDetail)
      .filter(r => !q || `${r.pharmacie} ${r.produit} ${r.ville || ''}`.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q))
      .sort((a, b) => (metrique === 'qte' ? b.quantite - a.quantite : b.valeur - a.valeur))
  }, [detailPeriode, rech, zoneDetail, metrique])

  // Export provisoire : synthèse (quantité et valeur côte à côte) + détail par pharmacie
  const exporter = async () => {
    const det = await chargerDetail()
    const zones = tcd.zones
    const titre = [[`Ventes ${labo || 'tous laboratoires'} — ${periodeLib}`], []]
    const entete1 = ['Laboratoire / Produit', ...zones.flatMap(z => [z, '']), 'TOTAL', '']
    const entete2 = ['', ...zones.flatMap(() => ['Qté', 'Valeur (F)']), 'Qté', 'Valeur (F)']
    const ligne = (nom, o) => [nom, ...zones.flatMap(z => [o.zones[z]?.q || 0, Math.round(o.zones[z]?.v || 0)]), o.q, Math.round(o.v)]
    const data = [...titre, entete1, entete2]
    tcd.labs.forEach(([l, L]) => {
      data.push(ligne(l, L))
      Object.entries(L.produits).sort((a, b) => b[1].q - a[1].q).forEach(([p, P]) => data.push(ligne('   ' + p, P)))
    })
    data.push(ligne('TOTAL GÉNÉRAL', tcd.total))
    const ws = XLSX.utils.aoa_to_sheet(data)
    ws['!merges'] = zones.map((_, i) => ({ s: { r: 2, c: 1 + i * 2 }, e: { r: 2, c: 2 + i * 2 } }))
      .concat([{ s: { r: 2, c: 1 + zones.length * 2 }, e: { r: 2, c: 2 + zones.length * 2 } }])
    ws['!cols'] = [{ wch: 46 }, ...zones.flatMap(() => [{ wch: 8 }, { wch: 12 }]), { wch: 9 }, { wch: 13 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Synthèse par ville')
    if (det) {
      const lignes = det.filter(r => filtre(r) && dansPeriode(r, mois))
        .sort((a, b) => a.laboratoire.localeCompare(b.laboratoire) || a.produit.localeCompare(b.produit) || b.quantite - a.quantite)
        .map(r => ({ Mois: r.mois, Laboratoire: r.laboratoire, Produit: r.produit, Pharmacie: r.pharmacie, Ville: r.ville, Zone: r.zone,
          'Quantité': Number(r.quantite), 'Prix de cession (F)': Number(r.prix_cession) || null, 'Valeur (F)': Math.round(Number(r.valeur)) }))
      const wd = XLSX.utils.json_to_sheet(lignes)
      wd['!cols'] = [{ wch: 9 }, { wch: 22 }, { wch: 40 }, { wch: 32 }, { wch: 16 }, { wch: 14 }, { wch: 9 }, { wch: 12 }, { wch: 13 }]
      wd['!autofilter'] = { ref: `A1:I${lignes.length + 1}` }
      XLSX.utils.book_append_sheet(wb, wd, 'Par pharmacie')
    }
    XLSX.writeFile(wb, `Ventes_${(labo || 'agence').replace(/\s+/g, '_')}_${mois === 'annee' ? annee : mois}.xlsx`)
  }

  if (moisDispo && !moisDispo.length) return (
    <div className={`${card} p-8 text-center`}>
      <i className="ti ti-chart-bar text-3xl text-[#5B6B85]"></i>
      <p className="text-sm font-semibold text-[#172B4D] mt-2">Aucune vente importée pour l'instant</p>
      <p className="text-xs text-[#5B6B85] mt-1">Importez un export extranet dans l'onglet « Imports » pour voir votre tableau de bord.</p>
    </div>
  )
  if (!moisDispo || (loading && !rows.length)) return <p className="text-[#087F5B] font-medium">Chargement…</p>

  const moisAnnee = (moisDispo || []).filter(m => m.mois.startsWith(String(annee))).map(m => m.mois)
  const unite = metrique === 'qte' ? 'boîtes' : 'FCFA'

  return (
    <div className="flex flex-col gap-5">
      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-2">
        <select value={annee || ''} onChange={e => { const a = Number(e.target.value); setAnnee(a); setMois('annee') }}
          className="p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm font-semibold text-[#172B4D]">
          {annees.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <select value={mois || ''} onChange={e => setMois(e.target.value)}
          className="p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm font-semibold text-[#172B4D]">
          <option value="annee">Toute l'année {annee}</option>
          {moisAnnee.map(m => <option key={m} value={m}>{libMois(m)}</option>)}
        </select>
        <select value={labo} onChange={e => setLabo(e.target.value)}
          className="p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm text-[#172B4D] max-w-[220px]">
          <option value="">Tous les laboratoires ({labos.length})</option>
          {labos.map(l => <option key={l} value={l}>{l}</option>)}
        </select>
        <div className="bg-white border border-[#E1E7EC] rounded-xl p-1 flex ml-auto">
          {[['qte', 'Boîtes'], ['val', 'FCFA']].map(([k, l]) => (
            <button key={k} onClick={() => setMetrique(k)}
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${metrique === k ? 'bg-[#087F5B] text-white' : 'text-[#5B6B85]'}`}>{l}</button>
          ))}
        </div>
      </div>

      {/* Chiffres clés */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Boîtes vendues" value={fmt(stats.qte)} evo={mois === 'annee' ? undefined : stats.evoQte} icon="ti-package" tone="bg-[#EAF6F1] text-[#087F5B]" />
        <Kpi label="Valeur (prix de cession)" value={fmtF(stats.val)} evo={mois === 'annee' ? undefined : stats.evoVal} icon="ti-coin" tone="bg-[#FEF6E7] text-[#B45309]" />
        <Kpi label="Produits vendus" value={fmt(stats.nbProduits)} icon="ti-pill" tone="bg-[#F3EEFF] text-[#7C3AED]" />
        <Kpi label="Zones couvertes" value={fmt(stats.nbZones)} icon="ti-map-pin" tone="bg-[#EDF3FE] text-[#2563EB]" />
      </div>

      {/* Les faits marquants */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className={`${card} p-4 border-t-4 border-t-[#087F5B]`}>
          <p className="text-xs font-bold text-[#087F5B] uppercase tracking-wider flex items-center gap-1.5"><i className="ti ti-trophy"></i>Produit {mois === 'annee' ? "de l'année" : 'du mois'}</p>
          {stats.produitTop ? <>
            <p className="text-base font-extrabold text-[#172B4D] mt-2 leading-snug">{stats.produitTop[0]}</p>
            <p className="text-xs text-[#5B6B85] mt-0.5">{stats.laboProduitTop}</p>
            <p className="text-sm text-[#172B4D] mt-2"><b>{metrique === 'qte' ? `${fmt(stats.produitTop[1])} boîtes` : fmtF(stats.produitTop[1])}</b>
              {stats.zonesProduitTop && <span className="text-[#5B6B85]"> · surtout en {stats.zonesProduitTop[0]}</span>}</p>
          </> : <p className="text-sm text-[#5B6B85] mt-2">—</p>}
        </div>
        <div className={`${card} p-4 border-t-4 border-t-[#B45309]`}>
          <p className="text-xs font-bold text-[#B45309] uppercase tracking-wider flex items-center gap-1.5"><i className="ti ti-flask"></i>Labo en tête</p>
          {stats.laboTop ? <>
            <p className="text-base font-extrabold text-[#172B4D] mt-2">{stats.laboTop[0]}</p>
            <p className="text-sm text-[#172B4D] mt-2"><b>{metrique === 'qte' ? `${fmt(stats.laboTop[1])} boîtes` : fmtF(stats.laboTop[1])}</b>
              <span className="text-[#5B6B85]"> · {stats.partLaboTop} % des ventes</span></p>
          </> : <p className="text-sm text-[#5B6B85] mt-2">—</p>}
        </div>
        <div className={`${card} p-4 border-t-4 border-t-[#2563EB]`}>
          <p className="text-xs font-bold text-[#2563EB] uppercase tracking-wider flex items-center gap-1.5"><i className="ti ti-rocket"></i>Labo qui s'est démarqué</p>
          {mois === 'annee' ? (
            <p className="text-sm text-[#5B6B85] mt-2">Choisissez un mois pour voir la plus forte progression.</p>
          ) : stats.progression ? <>
            <p className="text-base font-extrabold text-[#172B4D] mt-2">{stats.progression[0]}</p>
            <p className="text-sm mt-2"><Evolution v={stats.progression[2]} /> <span className="text-[#5B6B85]">par rapport à {libMois(moisPrecedent(mois))}</span></p>
          </> : <p className="text-sm text-[#5B6B85] mt-2">Pas de mois précédent comparable.</p>}
        </div>
      </div>

      {/* Graphiques */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
        <div className={`${card} p-4`}>
          <p className="text-sm font-bold text-[#172B4D]">Ventes par zone</p>
          <p className="text-xs text-[#5B6B85] mb-4">{periodeLib} · en {unite}</p>
          {stats.zones.length ? <BarresZones data={stats.zones} metrique={metrique} /> : <p className="text-sm text-[#5B6B85]">Aucune vente.</p>}
        </div>
        <div className={`${card} p-4`}>
          <p className="text-sm font-bold text-[#172B4D]">Évolution {annee}</p>
          <p className="text-xs text-[#5B6B85] mb-4">Mois par mois, en {unite} · touchez un mois pour l'afficher</p>
          <ColonnesMois annee={annee} parMois={parMois} metrique={metrique} moisChoisi={mois} onChoisir={setMois} />
        </div>
      </div>

      {/* Tableau croisé : quantité et valeur côte à côte, comme la feuille SYNTHESE */}
      <div className={`${card} overflow-hidden`}>
        <div className="flex items-center justify-between gap-2 p-4">
          <div>
            <p className="text-sm font-bold text-[#172B4D]">Ventes par ville · labo et produit</p>
            <p className="text-xs text-[#5B6B85]">{periodeLib} · quantité et valeur au prix de cession · touchez un labo pour voir ses produits</p>
          </div>
          <button onClick={exporter} disabled={!courant.length || chargeDetail}
            className="bg-[#172B4D] text-white text-sm font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5 flex-shrink-0 disabled:opacity-60">
            <i className={`ti ${chargeDetail ? 'ti-loader-2 animate-spin' : 'ti-file-spreadsheet'}`}></i><span className="hidden sm:inline">Export Excel</span>
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="text-sm border-collapse min-w-full">
            <thead>
              <tr className="bg-[#172B4D] text-white">
                <th rowSpan={2} className="sticky left-0 z-10 bg-[#172B4D] text-left px-3 py-2 font-semibold min-w-[230px] align-bottom">Laboratoire / produit</th>
                {tcd.zones.map(z => <th key={z} colSpan={2} className="px-3 pt-2 pb-1 font-semibold text-center whitespace-nowrap border-l border-white/15">{z}</th>)}
                <th colSpan={2} className="px-3 pt-2 pb-1 font-bold text-center border-l border-white/15">TOTAL</th>
              </tr>
              <tr className="bg-[#21385F] text-[#C9D3E3] text-[11px]">
                {[...tcd.zones, 'TOTAL'].map(z => (
                  <Fragment key={z}>
                    <th className="px-2 py-1 font-semibold text-right border-l border-white/15">Qté</th>
                    <th className="px-2 py-1 font-semibold text-right">Valeur</th>
                  </Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {tcd.labs.map(([l, L]) => (
                <Fragment key={l}>
                  <tr onClick={() => setOuverts(o => ({ ...o, [l]: !o[l] }))} className="bg-[#EAF6F1] cursor-pointer border-t border-[#E1E7EC]">
                    <td className="sticky left-0 bg-[#EAF6F1] px-3 py-2 font-bold text-[#172B4D]">
                      <i className={`ti ${ouverts[l] ? 'ti-chevron-down' : 'ti-chevron-right'} text-[#5B6B85] mr-1`}></i>{l}
                    </td>
                    {tcd.zones.map(z => (
                      <Fragment key={z}>
                        <td className="px-2 py-2 text-right font-bold text-[#172B4D] whitespace-nowrap border-l border-[#D5E9E0]">{L.zones[z] ? fmt(L.zones[z].q) : '-'}</td>
                        <td className="px-2 py-2 text-right text-[#172B4D] whitespace-nowrap">{L.zones[z] ? fmt(L.zones[z].v) : '-'}</td>
                      </Fragment>
                    ))}
                    <td className="px-2 py-2 text-right font-extrabold text-[#172B4D] whitespace-nowrap border-l border-[#D5E9E0]">{fmt(L.q)}</td>
                    <td className="px-2 py-2 text-right font-extrabold text-[#172B4D] whitespace-nowrap">{fmt(L.v)}</td>
                  </tr>
                  {ouverts[l] && Object.entries(L.produits).sort((a, b) => (metrique === 'qte' ? b[1].q - a[1].q : b[1].v - a[1].v)).map(([p, P]) => (
                    <tr key={l + p} className="border-t border-[#F0F2F5]">
                      <td className="sticky left-0 bg-white pl-8 pr-3 py-1.5 text-[#172B4D]">{p}</td>
                      {tcd.zones.map(z => (
                        <Fragment key={z}>
                          <td className="px-2 py-1.5 text-right text-[#172B4D] whitespace-nowrap border-l border-[#F0F2F5]">{P.zones[z] ? fmt(P.zones[z].q) : '-'}</td>
                          <td className="px-2 py-1.5 text-right text-[#5B6B85] whitespace-nowrap">{P.zones[z] ? fmt(P.zones[z].v) : '-'}</td>
                        </Fragment>
                      ))}
                      <td className="px-2 py-1.5 text-right font-semibold text-[#172B4D] whitespace-nowrap border-l border-[#F0F2F5]">{fmt(P.q)}</td>
                      <td className="px-2 py-1.5 text-right font-semibold text-[#172B4D] whitespace-nowrap">{fmt(P.v)}</td>
                    </tr>
                  ))}
                </Fragment>
              ))}
              <tr className="bg-[#172B4D] text-white">
                <td className="sticky left-0 bg-[#172B4D] px-3 py-2 font-bold">TOTAL GÉNÉRAL</td>
                {tcd.zones.map(z => (
                  <Fragment key={z}>
                    <td className="px-2 py-2 text-right font-bold whitespace-nowrap border-l border-white/15">{fmt(tcd.total.zones[z]?.q)}</td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">{fmt(tcd.total.zones[z]?.v)}</td>
                  </Fragment>
                ))}
                <td className="px-2 py-2 text-right font-extrabold whitespace-nowrap border-l border-white/15">{fmt(tcd.total.q)}</td>
                <td className="px-2 py-2 text-right font-extrabold whitespace-nowrap">{fmt(tcd.total.v)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Détail par pharmacie */}
      <div className={`${card} overflow-hidden`}>
        <div className="flex items-center justify-between gap-2 p-4">
          <div>
            <p className="text-sm font-bold text-[#172B4D]">Ventes par pharmacie</p>
            <p className="text-xs text-[#5B6B85]">{periodeLib} · chaque pharmacie cliente, avec sa ville, ses produits et ses quantités</p>
          </div>
          {!voirDetail && (
            <button onClick={async () => { setVoirDetail(true); await chargerDetail() }}
              className="bg-[#EDF3FE] text-[#2563EB] text-sm font-semibold px-3 py-2 rounded-xl flex-shrink-0">Afficher</button>
          )}
        </div>
        {voirDetail && (
          chargeDetail && !detail ? <p className="px-4 pb-4 text-sm text-[#087F5B]">Chargement…</p> : (
            <>
              <div className="px-4 pb-3 grid grid-cols-1 md:grid-cols-3 gap-2">
                <div className="relative md:col-span-2">
                  <i className="ti ti-search absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3]"></i>
                  <input value={rech} onChange={e => setRech(e.target.value)} placeholder="Rechercher une pharmacie, un produit, une ville…"
                    className="w-full pl-9 p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm text-[#172B4D] focus:outline-none focus:border-[#087F5B]" />
                </div>
                <select value={zoneDetail} onChange={e => setZoneDetail(e.target.value)}
                  className="p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm text-[#172B4D]">
                  <option value="">Toutes les zones</option>
                  {trierZones([...new Set(detailPeriode.map(r => r.zone))]).map(z => <option key={z} value={z}>{z}</option>)}
                </select>
              </div>
              <p className="px-4 pb-2 text-xs text-[#5B6B85]">
                {fmt(new Set(detailFiltre.map(r => r.pharmacie)).size)} pharmacies · {fmt(detailFiltre.reduce((s, r) => s + Number(r.quantite), 0))} boîtes · {fmtF(detailFiltre.reduce((s, r) => s + Number(r.valeur), 0))}
              </p>
              <div className="overflow-x-auto">
                <table className="text-sm border-collapse min-w-full">
                  <thead>
                    <tr className="bg-[#F4F7F9] text-[#5B6B85] text-xs uppercase tracking-wide">
                      <th className="text-left px-3 py-2 font-bold">Pharmacie</th>
                      <th className="text-left px-3 py-2 font-bold">Ville</th>
                      <th className="text-left px-3 py-2 font-bold">Produit</th>
                      <th className="text-left px-3 py-2 font-bold">Labo</th>
                      {mois === 'annee' && <th className="text-left px-3 py-2 font-bold">Mois</th>}
                      <th className="text-right px-3 py-2 font-bold">Qté</th>
                      <th className="text-right px-3 py-2 font-bold">Valeur</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailFiltre.slice(0, 300).map((r, i) => (
                      <tr key={i} className="border-t border-[#F0F2F5]">
                        <td className="px-3 py-2 font-semibold text-[#172B4D] whitespace-nowrap">{r.pharmacie}</td>
                        <td className="px-3 py-2 text-[#5B6B85] whitespace-nowrap">{r.ville || r.zone}</td>
                        <td className="px-3 py-2 text-[#172B4D] min-w-[220px]">{r.produit}</td>
                        <td className="px-3 py-2 text-[#5B6B85] whitespace-nowrap">{r.laboratoire}</td>
                        {mois === 'annee' && <td className="px-3 py-2 text-[#5B6B85] whitespace-nowrap">{COURTS[Number(r.mois.slice(5)) - 1]}</td>}
                        <td className="px-3 py-2 text-right font-bold text-[#172B4D]">{fmt(r.quantite)}</td>
                        <td className="px-3 py-2 text-right text-[#172B4D] whitespace-nowrap">{r.statut === 'ok' ? fmt(r.valeur) : <span className="text-[#B45309] text-xs font-semibold">en attente</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {detailFiltre.length > 300 && <p className="px-4 py-3 text-xs text-[#5B6B85] text-center">300 premières lignes sur {fmt(detailFiltre.length)} : affinez la recherche, ou utilisez l'export Excel pour tout avoir.</p>}
            </>
          )
        )}
      </div>
    </div>
  )
}