import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../supabase'
import { NOMS_MOIS, MOIS_COURT, fmt, fmtF, rpcTout, trierZones, construireTcd, grouper } from './ventesCalculs'
import { exporterBilan } from './exportVentes'
import { exporterBilanPdf } from './bilanPdf'

// Bilan annuel des ventes grossistes.
// L'extranet ne donne que 6 mois par export : chaque import ajoute ses mois (et remplace
// ceux déjà présents). Le bilan se construit donc au fil des imports : « provisoire »
// tant qu'il manque des mois, « complet » dès que les 12 mois de l'année sont là.

const card = 'bg-white rounded-2xl border border-[#E1E7EC]'
const SEUIL_FAIBLE = 0.2   // un mois sous 20 % du mois médian est signalé « à vérifier »
const mediane = (xs) => {
  const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const pctTxt = (x) => (x === null || x === undefined ? '—' : `${x >= 0 ? '+' : ''}${Math.round(x * 100)} %`)

function Evo({ x }) {
  if (x === null || x === undefined) return <span className="text-xs text-[#5B6B85]">—</span>
  const up = x >= 0
  return <span className={`text-xs font-bold whitespace-nowrap ${up ? 'text-[#15803D]' : 'text-[#DC2626]'}`}>
    <i className={`ti ${up ? 'ti-trending-up' : 'ti-trending-down'}`}></i> {pctTxt(x)}</span>
}

function Kpi({ label, value, sub, icon, tone }) {
  return (
    <div className={`${card} p-4`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-[#5B6B85] font-semibold">{label}</p>
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-[17px] ${tone}`}><i className={`ti ${icon}`}></i></span>
      </div>
      <p className={`${String(value).length > 9 ? 'text-[18px] sm:text-[24px]' : 'text-[26px]'} font-extrabold text-[#172B4D] leading-tight mt-1.5 whitespace-nowrap`}>{value}</p>
      <p className="text-xs text-[#5B6B85] mt-1 min-h-4">{sub}</p>
    </div>
  )
}

function Classement({ titre, icon, lignes, metrique, total, avecLabo }) {
  const max = Math.max(...lignes.map(([, x]) => (metrique === 'qte' ? x.q : x.v)), 1)
  return (
    <div className={`${card} p-4 min-w-0`}>
      <p className="text-sm font-bold text-[#172B4D] flex items-center gap-1.5 mb-3"><i className={`ti ${icon} text-[#087F5B]`}></i>{titre}</p>
      <div className="flex flex-col gap-2.5">
        {lignes.map(([nom, x], i) => {
          const val = metrique === 'qte' ? x.q : x.v
          return (
            <div key={nom} className="min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm text-[#172B4D] truncate min-w-0"><b className="text-[#5B6B85] mr-1.5">{i + 1}</b>{nom}</span>
                <span className="text-sm font-bold text-[#172B4D] whitespace-nowrap">{metrique === 'qte' ? fmt(val) : fmtF(val)}
                  <span className="text-xs text-[#5B6B85] font-medium ml-1">{total ? Math.round((val / total) * 100) : 0} %</span></span>
              </div>
              {avecLabo && <p className="text-[11px] text-[#5B6B85] -mt-0.5">{x.labo}</p>}
              <div className="h-1.5 bg-[#F0F2F5] rounded-full mt-1"><div className="h-1.5 rounded-full" style={{ width: `${(val / max) * 100}%`, background: i === 0 ? '#087F5B' : '#5FB89B' }} /></div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function Bilan({ profile }) {
  const [moisDispo, setMoisDispo] = useState(null)
  const [annee, setAnnee] = useState(null)
  const [labo, setLabo] = useState('')
  const [metrique, setMetrique] = useState('qte')
  const [lignes, setLignes] = useState([])
  const [pharmas, setPharmas] = useState([])
  const [loading, setLoading] = useState(true)
  const [erreur, setErreur] = useState('')
  const [agenceNom, setAgenceNom] = useState('')
  const [exportEnCours, setExportEnCours] = useState(false)
  const [voirPharmas, setVoirPharmas] = useState(false)

  useEffect(() => {
    supabase.rpc('mt_ventes_mois').then(({ data, error }) => {
      if (error) setErreur('Mois disponibles : ' + error.message)
      const d = data || []
      setMoisDispo(d)
      if (d.length) setAnnee(Number(d.at(-1).mois.slice(0, 4))); else setLoading(false)
    })
    if (profile?.agence_id) supabase.from('agences').select('nom').eq('id', profile.agence_id)
      .then(({ data }) => setAgenceNom((Array.isArray(data) ? data[0] : data)?.nom || ''))
  }, [])

  // Ventes de l'année et de l'année précédente (pour la comparaison)
  useEffect(() => {
    if (!annee) return
    setLoading(true)
    rpcTout('mt_ventes_agence', { p_debut: `${annee - 1}-01-01`, p_fin: `${annee}-12-31` }).then(({ data, error }) => {
      if (error) setErreur('Ventes : ' + error.message)
      setLignes(data || []); setLoading(false)
    })
  }, [annee])

  // Pharmacies clientes de l'année (du labo choisi, le cas échéant)
  useEffect(() => {
    if (!annee) return
    rpcTout('mt_bilan_pharmacies', { p_annee: annee, p_labo: labo || null }).then(({ data, error }) => {
      if (error) setErreur('Pharmacies : ' + error.message)
      setPharmas(data || [])
    })
  }, [annee, labo])

  const annees = useMemo(() => [...new Set((moisDispo || []).map(m => Number(m.mois.slice(0, 4))))].sort(), [moisDispo])
  const labos = useMemo(() => [...new Set(lignes.filter(r => r.mois.startsWith(String(annee))).map(r => r.laboratoire))].sort(), [lignes, annee])

  const b = useMemo(() => {
    if (!annee || !moisDispo) return null
    const Y = String(annee), P = String(annee - 1)
    const deLabo = (r) => !labo || r.laboratoire === labo
    const L = lignes.filter(r => deLabo(r) && r.mois.startsWith(Y))
    const Lp = lignes.filter(r => deLabo(r) && r.mois.startsWith(P))
    const val = (x) => (metrique === 'qte' ? x.q : x.v)

    // État des 12 mois (d'après les imports de l'agence, tous labos confondus)
    const dispo = Object.fromEntries(moisDispo.map(m => [m.mois, Number(m.quantite)]))
    const med = mediane(moisDispo.map(m => Number(m.quantite)))
    const parMois = grouper(L, 'mois')
    const mois12 = Array.from({ length: 12 }, (_, i) => {
      const mois = `${Y}-${String(i + 1).padStart(2, '0')}`
      const present = mois in dispo
      const etat = !present ? 'manquant' : dispo[mois] < med * SEUIL_FAIBLE ? 'faible' : 'ok'
      return { mois, etat, q: parMois[mois]?.q || 0, v: parMois[mois]?.v || 0 }
    })
    const presents = mois12.filter(m => m.etat !== 'manquant')
    const nbMois = presents.length
    const total = { q: presents.reduce((s, m) => s + m.q, 0), v: presents.reduce((s, m) => s + m.v, 0) }
    const tri = [...presents].sort((a, c) => val(c) - val(a))

    // Comparaison avec l'année précédente, sur les mois présents les deux années
    const communs = presents.map(m => m.mois.slice(5)).filter(mm => `${P}-${mm}` in dispo)
    const somme = (list, mm) => list.filter(r => mm.includes(r.mois.slice(5))).reduce((s, r) => ({ q: s.q + Number(r.quantite), v: s.v + Number(r.valeur) }), { q: 0, v: 0 })
    const compare = communs.length ? { mois: communs, avant: somme(Lp, communs), apres: somme(L, communs) } : null

    const trier = (m) => Object.entries(m).sort((a, c) => val(c[1]) - val(a[1]))

    // Semestres : comparaison des moyennes mensuelles (les semestres peuvent être incomplets)
    const nbMoisS1 = presents.filter(m => m.mois.slice(5) <= '06').length
    const nbMoisS2 = nbMois - nbMoisS1
    const cleSem = labo ? 'produit' : 'laboratoire'
    const sem = {}
    L.forEach(r => {
      const s = (sem[r[cleSem]] ||= { s1: { q: 0, v: 0 }, s2: { q: 0, v: 0 } })
      const k = r.mois.slice(5) <= '06' ? 's1' : 's2'
      s[k].q += Number(r.quantite); s[k].v += Number(r.valeur)
    })
    const evoSem = (s) => {
      if (!nbMoisS1 || !nbMoisS2) return null
      const a = val(s.s1) / nbMoisS1, c = val(s.s2) / nbMoisS2
      return a > 0 ? (c - a) / a : null
    }
    const tendance = (x) => (x === null ? '' : x > 0.05 ? 'Accélère' : x < -0.05 ? 'Ralentit' : 'Stable')
    const semestres = Object.entries(sem).map(([nom, s]) => { const e = evoSem(s); return { nom, ...s, evo: e, tendance: tendance(e) } })
      .sort((a, c) => val(c.s1) + val(c.s2) - val(a.s1) - val(a.s2))
    const st = semestres.reduce((t, s) => ({ s1: { q: t.s1.q + s.s1.q, v: t.s1.v + s.s1.v }, s2: { q: t.s2.q + s.s2.q, v: t.s2.v + s.s2.v } }), { s1: { q: 0, v: 0 }, s2: { q: 0, v: 0 } })
    const semTotal = { ...st, evo: evoSem(st) }

    // Pharmacies : nouvelles = premier achat dans l'année, si des ventes antérieures sont importées
    const nouvellesConnues = moisDispo.some(m => m.mois < `${Y}-01`)
    const pharmacies = pharmas.map(p => ({ ...p, nouvelle: p.premier_mois >= `${Y}-01` }))
      .sort((a, c) => Number(c.quantite) - Number(a.quantite))
    const nouvelles = nouvellesConnues ? pharmacies.filter(p => p.nouvelle) : []
    const parZone = {}
    pharmacies.forEach(p => {
      const z = (parZone[p.zone] ||= { n: 0, nouv: 0, q: 0, v: 0 })
      z.n++; if (p.nouvelle) z.nouv++; z.q += Number(p.quantite); z.v += Number(p.valeur)
    })
    const zonesPharma = trierZones(Object.keys(parZone)).map(z => [z, parZone[z]])

    return {
      agence: agenceNom, labo, annee, metrique, lignes: L, mois12, nbMois, complet: nbMois === 12,
      manquants: mois12.filter(m => m.etat === 'manquant').map(m => m.mois),
      aVerifier: mois12.filter(m => m.etat === 'faible').map(m => m.mois),
      total, meilleur: tri[0] || null, faible: tri.length > 1 ? tri.at(-1) : null, compare,
      produits: trier(grouper(L, 'produit')), labos: trier(grouper(L, 'laboratoire')), zones: trier(grouper(L, 'zone')),
      nbMoisS1, nbMoisS2, semestres, semTotal,
      pharmacies, nouvelles, nouvellesConnues, parZone, zonesPharma,
      tcd: construireTcd(L, metrique),
    }
  }, [annee, labo, metrique, lignes, pharmas, moisDispo, agenceNom])

  const exporter = async (format) => {
    setExportEnCours(format)
    try { await (format === 'pdf' ? exporterBilanPdf(b) : exporterBilan(b)) } catch (e) { alert("L'export a échoué : " + e.message) }
    setExportEnCours(false)
  }

  if (moisDispo && !moisDispo.length) return (
    <div className={`${card} p-8 text-center`}>
      <i className="ti ti-report-analytics text-3xl text-[#5B6B85]"></i>
      <p className="text-sm font-semibold text-[#172B4D] mt-2">Aucune vente importée pour l'instant</p>
      <p className="text-xs text-[#5B6B85] mt-1">Le bilan se construit au fil des imports d'exports extranet.</p>
    </div>
  )
  if (!b || loading) return <p className="text-[#087F5B] font-medium">Chargement…</p>

  const libM = (m) => `${NOMS_MOIS[Number(m.slice(5)) - 1].toLowerCase()} ${m.slice(0, 4)}`
  const totalM = metrique === 'qte' ? b.total.q : b.total.v
  const affiche = (x) => (metrique === 'qte' ? fmt(x) : fmtF(x))

  return (
    <div className="flex flex-col gap-5">
      {erreur && (
        <div className="bg-[#FDECEC] border border-[#F5C2C2] text-[#B42318] text-sm rounded-xl p-3 flex gap-2">
          <i className="ti ti-alert-triangle text-lg"></i><span>Le bilan n'a pas pu être chargé entièrement. {erreur}</span>
        </div>
      )}

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-2">
        <select value={annee} onChange={e => { setAnnee(Number(e.target.value)); setLabo('') }}
          className="p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm font-semibold text-[#172B4D]">
          {annees.map(a => <option key={a} value={a}>Bilan {a}</option>)}
        </select>
        <select value={labo} onChange={e => setLabo(e.target.value)}
          className="p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm text-[#172B4D] max-w-[220px]">
          <option value="">Tous les laboratoires ({labos.length})</option>
          {labos.map(l => <option key={l} value={l}>{l}</option>)}
        </select>
        <div className="bg-white border border-[#E1E7EC] rounded-xl p-1 flex">
          {[['qte', 'Boîtes'], ['val', 'FCFA']].map(([k, l]) => (
            <button key={k} onClick={() => setMetrique(k)}
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${metrique === k ? 'bg-[#087F5B] text-white' : 'text-[#5B6B85]'}`}>{l}</button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          {[['pdf', 'PDF', 'ti-file-type-pdf', 'bg-[#B42318]'], ['xlsx', 'Excel', 'ti-file-spreadsheet', 'bg-[#172B4D]']].map(([f, l, ic, bg]) => (
            <button key={f} onClick={() => exporter(f)} disabled={!b.nbMois || !!exportEnCours}
              className={`${bg} text-white text-sm font-semibold px-3 py-2.5 rounded-xl flex items-center gap-1.5 disabled:opacity-60`}>
              <i className={`ti ${exportEnCours === f ? 'ti-loader-2 animate-spin' : ic}`}></i>
              <span>{l}{labo ? ` ${labo}` : ''}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Statut du bilan */}
      {b.complet ? (
        <div className="rounded-2xl bg-[#EAF6F1] border border-[#B9DFD1] p-4 flex gap-3 items-start">
          <i className="ti ti-circle-check text-2xl text-[#087F5B]"></i>
          <div>
            <p className="font-bold text-[#087F5B]">Bilan {annee} complet</p>
            <p className="text-sm text-[#172B4D]">Les 12 mois de l'année sont importés.{b.aVerifier.length ? ` Vérifiez toutefois : ${b.aVerifier.map(libM).join(', ')} (ventes anormalement basses).` : ''}</p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FEF6E7] border border-[#F6D9A8] p-4 flex gap-3 items-start">
          <i className="ti ti-hourglass text-2xl text-[#B45309]"></i>
          <div>
            <p className="font-bold text-[#B45309]">Bilan provisoire · {b.nbMois} mois sur 12</p>
            <p className="text-sm text-[#172B4D]">
              {b.manquants.length === 12 ? `Aucun mois de ${annee} n'est encore importé.` : <>Il manque : {b.manquants.map(libM).join(', ')}.</>}
              {' '}Le bilan se complète automatiquement à chaque nouvel import de l'extranet.
              {b.aVerifier.length > 0 && <> À vérifier : <b>{b.aVerifier.map(libM).join(', ')}</b> (ventes anormalement basses, souvent un mois exporté avant sa fin : il sera remplacé au prochain export).</>}
            </p>
          </div>
        </div>
      )}

      {/* Les 12 mois */}
      <div className={`${card} p-4`}>
        <p className="text-sm font-bold text-[#172B4D] mb-3">Les 12 mois de {annee}</p>
        <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
          {b.mois12.map((m, i) => {
            const st = { ok: ['bg-[#EAF6F1] border-[#B9DFD1]', 'ti-circle-check text-[#087F5B]'], faible: ['bg-[#FEF6E7] border-[#F6D9A8]', 'ti-alert-triangle text-[#B45309]'], manquant: ['bg-[#F4F6F8] border-[#E1E7EC]', 'ti-circle-dashed text-[#9AA9C2]'] }[m.etat]
            return (
              <div key={m.mois} className={`rounded-xl border p-2 text-center ${st[0]}`}
                title={m.etat === 'manquant' ? 'Pas encore importé' : m.etat === 'faible' ? 'Anormalement bas : à vérifier ou ré-importer' : 'Importé'}>
                <p className="text-xs font-semibold text-[#172B4D] flex items-center justify-center gap-1"><i className={`ti ${st[1]}`}></i>{MOIS_COURT[i].replace('.', '')}</p>
                <p className="text-[11px] text-[#5B6B85] mt-0.5 whitespace-nowrap">{m.etat === 'manquant' ? '—' : metrique === 'qte' ? fmt(m.q) : fmt(m.v)}</p>
              </div>
            )
          })}
        </div>
      </div>

      {/* Chiffres clés */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Boîtes vendues" value={fmt(b.total.q)} sub={`sur ${b.nbMois} mois`} icon="ti-package" tone="bg-[#EAF6F1] text-[#087F5B]" />
        <Kpi label="Valeur (prix de cession)" value={fmtF(b.total.v)} sub={b.nbMois ? `${fmtF(b.total.v / b.nbMois)} / mois en moyenne` : ''} icon="ti-coin" tone="bg-[#FEF6E7] text-[#B45309]" />
        <Kpi label="Pharmacies clientes" value={fmt(b.pharmacies.length)} sub={b.nouvellesConnues ? `dont ${fmt(b.nouvelles.length)} nouvelles` : ''} icon="ti-building-store" tone="bg-[#EDF3FE] text-[#2563EB]" />
        <Kpi label="Meilleur mois" value={b.meilleur ? NOMS_MOIS[Number(b.meilleur.mois.slice(5)) - 1] : '—'}
          sub={b.meilleur ? `${affiche(metrique === 'qte' ? b.meilleur.q : b.meilleur.v)}${b.faible ? ` · plus faible : ${NOMS_MOIS[Number(b.faible.mois.slice(5)) - 1].toLowerCase()}` : ''}` : ''}
          icon="ti-trophy" tone="bg-[#F3EEFF] text-[#7C3AED]" />
      </div>

      {/* Comparaison avec l'année précédente */}
      <div className={`${card} p-4`}>
        <p className="text-sm font-bold text-[#172B4D]">Comparaison avec {annee - 1}</p>
        {b.compare ? (
          <>
            <p className="text-xs text-[#5B6B85] mb-3">Sur les {b.compare.mois.length} mois présents les deux années : {b.compare.mois.map(mm => MOIS_COURT[Number(mm) - 1]).join(', ')}</p>
            <div className="grid grid-cols-2 gap-3">
              {[['Boîtes', 'q', fmt], ['Valeur', 'v', fmtF]].map(([l, k, f]) => (
                <div key={k} className="rounded-xl bg-[#F4F6F8] p-3 min-w-0 overflow-hidden">
                  <p className="text-xs text-[#5B6B85] font-semibold">{l}</p>
                  <p className="text-sm text-[#172B4D] mt-1 whitespace-nowrap">{annee - 1} : <b>{f(b.compare.avant[k])}</b></p>
                  <p className="text-sm text-[#172B4D] whitespace-nowrap">{annee} : <b>{f(b.compare.apres[k])}</b></p>
                  <div className="mt-1"><Evo x={b.compare.avant[k] ? (b.compare.apres[k] - b.compare.avant[k]) / b.compare.avant[k] : null} /></div>
                </div>
              ))}
            </div>
          </>
        ) : <p className="text-sm text-[#5B6B85] mt-1">Pas de ventes {annee - 1} importées pour les mêmes mois : la comparaison apparaîtra dès qu'elles le seront.</p>}
      </div>

      {/* Classements de l'année */}
      <div className={`grid grid-cols-1 gap-3 ${labo ? 'lg:grid-cols-2' : 'lg:grid-cols-3'}`}>
        <Classement titre="Top 10 des produits" icon="ti-pill" lignes={b.produits.slice(0, 10)} metrique={metrique} total={totalM} avecLabo={!labo} />
        {!labo && <Classement titre="Laboratoires" icon="ti-flask" lignes={b.labos} metrique={metrique} total={totalM} />}
        <Classement titre="Villes" icon="ti-map-pin" lignes={b.zones} metrique={metrique} total={totalM} />
      </div>

      {/* Semestres */}
      <div className={`${card} overflow-hidden`}>
        <div className="p-4">
          <p className="text-sm font-bold text-[#172B4D]">1er semestre contre 2e semestre</p>
          <p className="text-xs text-[#5B6B85]">Moyenne mensuelle de chaque semestre · S1 : {b.nbMoisS1} mois importés sur 6 · S2 : {b.nbMoisS2} sur 6</p>
        </div>
        <div className="overflow-x-auto">
          <table className="text-sm min-w-full">
            <thead><tr className="bg-[#F4F6F8] text-[#5B6B85] text-xs uppercase">
              <th className="text-left px-4 py-2">{labo ? 'Produit' : 'Laboratoire'}</th>
              <th className="text-right px-3 py-2">S1</th><th className="text-right px-3 py-2">S2</th>
              <th className="text-right px-3 py-2">Évolution</th><th className="text-left px-3 py-2">Tendance</th>
            </tr></thead>
            <tbody>
              {b.semestres.map(s => (
                <tr key={s.nom} className="border-t border-[#F0F2F5]">
                  <td className="px-4 py-2 text-[#172B4D] font-medium">{s.nom}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{affiche(metrique === 'qte' ? s.s1.q : s.s1.v)}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{affiche(metrique === 'qte' ? s.s2.q : s.s2.v)}</td>
                  <td className="px-3 py-2 text-right"><Evo x={s.evo} /></td>
                  <td className="px-3 py-2"><span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${s.tendance === 'Accélère' ? 'bg-[#EAF6F1] text-[#087F5B]' : s.tendance === 'Ralentit' ? 'bg-[#FDECEC] text-[#B42318]' : 'text-[#5B6B85]'}`}>{s.tendance || '—'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(!b.nbMoisS1 || !b.nbMoisS2) && <p className="text-xs text-[#5B6B85] px-4 py-3 border-t border-[#F0F2F5]">L'évolution s'affichera quand les deux semestres auront au moins un mois importé.</p>}
      </div>

      {/* Pharmacies par ville */}
      <div className={`${card} overflow-hidden`}>
        <div className="p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-[#172B4D]">Pharmacies clientes par ville</p>
            <p className="text-xs text-[#5B6B85]">{b.nouvellesConnues ? `Nouvelle = premier achat${labo ? ` de ${labo}` : ''} en ${annee}` : `Les nouvelles pharmacies seront repérées dès que des ventes antérieures à ${annee} seront importées.`}</p>
          </div>
          <button onClick={() => setVoirPharmas(v => !v)} className="text-sm font-semibold text-[#087F5B] whitespace-nowrap">{voirPharmas ? 'Masquer la liste' : 'Voir la liste'}</button>
        </div>
        <div className="overflow-x-auto">
          <table className="text-sm min-w-full">
            <thead><tr className="bg-[#F4F6F8] text-[#5B6B85] text-xs uppercase">
              <th className="text-left px-4 py-2">Zone</th><th className="text-right px-3 py-2">Pharmacies</th>
              {b.nouvellesConnues && <th className="text-right px-3 py-2">Nouvelles</th>}
              <th className="text-right px-3 py-2">Boîtes</th><th className="text-right px-4 py-2">Valeur</th>
            </tr></thead>
            <tbody>
              {b.zonesPharma.map(([z, x]) => (
                <tr key={z} className="border-t border-[#F0F2F5]">
                  <td className="px-4 py-2 font-medium text-[#172B4D]">{z}</td>
                  <td className="px-3 py-2 text-right">{fmt(x.n)}</td>
                  {b.nouvellesConnues && <td className="px-3 py-2 text-right">{x.nouv ? <b className="text-[#087F5B]">+{x.nouv}</b> : '—'}</td>}
                  <td className="px-3 py-2 text-right whitespace-nowrap">{fmt(x.q)}</td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">{fmtF(x.v)}</td>
                </tr>
              ))}
              <tr className="bg-[#172B4D] text-white font-bold">
                <td className="px-4 py-2">TOTAL</td><td className="px-3 py-2 text-right">{fmt(b.pharmacies.length)}</td>
                {b.nouvellesConnues && <td className="px-3 py-2 text-right">+{fmt(b.nouvelles.length)}</td>}
                <td className="px-3 py-2 text-right whitespace-nowrap">{fmt(b.zonesPharma.reduce((s, [, x]) => s + x.q, 0))}</td>
                <td className="px-4 py-2 text-right whitespace-nowrap">{fmtF(b.zonesPharma.reduce((s, [, x]) => s + x.v, 0))}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {voirPharmas && (
          <div className="max-h-[420px] overflow-y-auto border-t border-[#E1E7EC]">
            {b.pharmacies.map(p => (
              <div key={p.pharmacie} className="flex items-center justify-between gap-2 px-4 py-2 border-b border-[#F0F2F5] text-sm">
                <div className="min-w-0">
                  <p className="text-[#172B4D] font-medium truncate">{p.pharmacie}{b.nouvellesConnues && p.nouvelle && <span className="ml-1.5 text-[10px] font-bold bg-[#EAF6F1] text-[#087F5B] px-1.5 py-0.5 rounded">NOUVELLE</span>}</p>
                  <p className="text-xs text-[#5B6B85]">{p.ville || p.zone} · {p.zone}</p>
                </div>
                <span className="font-bold text-[#172B4D] whitespace-nowrap">{affiche(metrique === 'qte' ? p.quantite : p.valeur)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}