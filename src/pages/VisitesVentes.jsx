import { useState, useEffect, useMemo } from 'react'
import { NOMS_MOIS, fmt, fmtF, pct, rpcTout, trierZones } from './ventesCalculs'

// Croisement visites × ventes, zone par zone (Manager et Country Manager).
// Visites = visites « Réalisée » des délégués qui suivent la zone ; un délégué
// qui suit plusieurs zones voit ses visites réparties à parts égales.

const card = 'bg-white rounded-2xl border border-[#E1E7EC]'
const libMois = (m) => (m ? `${NOMS_MOIS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : '')
const moisPrecedent = (m) => {
  const [a, mm] = m.split('-').map(Number)
  return mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, '0')}`
}
const mediane = (xs) => {
  const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const fmtV = (n) => (Number.isInteger(n) ? fmt(n) : String(Math.round(n * 10) / 10).replace('.', ','))

// Signal de chaque zone, par rapport aux médianes de l'agence
const SIGNAUX = {
  efficace: { txt: 'Ventes fortes, peu de visites', icon: 'ti-bolt', cls: 'bg-[#EAF6F1] text-[#087F5B]', aide: 'Zone qui vend bien avec peu d\'effort : à préserver.' },
  solide: { txt: 'Visites et ventes fortes', icon: 'ti-circle-check', cls: 'bg-[#EDF3FE] text-[#2563EB]', aide: 'L\'effort terrain se traduit en ventes.' },
  analyser: { txt: 'Beaucoup de visites, peu de ventes', icon: 'ti-alert-triangle', cls: 'bg-[#FEF6E7] text-[#B45309]', aide: 'Vérifier le ciblage, les produits présentés ou le stock des pharmacies.' },
  faible: { txt: 'Peu de visites, peu de ventes', icon: 'ti-arrow-down-right', cls: 'bg-[#F4F6F8] text-[#5B6B85]', aide: 'Zone à développer, ou à faible potentiel.' },
  nonCouverte: { txt: 'Aucun délégué', icon: 'ti-user-off', cls: 'bg-[#FDECEC] text-[#B42318]', aide: 'Des ventes sans délégué attribué : à couvrir dans l\'onglet Délégués.' },
}

function Evo({ a, b }) {
  const p = pct(a, b)
  if (p === null) return null
  return <span className={`text-[11px] font-bold whitespace-nowrap ${p >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'}`}>{p >= 0 ? '+' : ''}{p} %</span>
}

// Nuage de points : une zone = un point (visites en abscisse, ventes en ordonnée)
function Nuage({ zones, medV, medS, metrique }) {
  const [survol, setSurvol] = useState(null)
  const W = 640, H = 360, g = { l: 56, r: 18, t: 18, b: 42 }
  const val = (z) => (metrique === 'qte' ? z.q : z.v)
  const maxX = Math.max(...zones.map(z => z.visites), 1) * 1.08
  const maxY = Math.max(...zones.map(val), 1) * 1.1
  const x = (v) => g.l + (v / maxX) * (W - g.l - g.r)
  const y = (v) => H - g.b - (v / maxY) * (H - g.t - g.b)
  const ticks = (max) => { const pas = Math.pow(10, Math.floor(Math.log10(max / 4 || 1))); const st = [1, 2, 5, 10].map(k => k * pas).find(s => max / s <= 5) || pas * 10; return Array.from({ length: Math.floor(max / st) + 1 }, (_, i) => i * st) }
  const court = (n) => (metrique === 'qte' ? fmt(n) : n >= 1e6 ? `${String(Math.round(n / 1e5) / 10).replace('.', ',')} M` : fmt(n))
  const z0 = survol && zones.find(z => z.zone === survol)
  return (
    <div className="overflow-x-auto"><div className="relative min-w-[560px]">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Visites et ventes par zone">
        {/* Quadrants autour des médianes */}
        <rect x={x(medV)} y={g.t} width={W - g.r - x(medV)} height={y(medS) - g.t} fill="#EDF3FE" opacity="0.5" />
        <rect x={x(medV)} y={y(medS)} width={W - g.r - x(medV)} height={H - g.b - y(medS)} fill="#FEF6E7" opacity="0.7" />
        <rect x={g.l} y={g.t} width={x(medV) - g.l} height={y(medS) - g.t} fill="#EAF6F1" opacity="0.6" />
        {ticks(maxY).map(t => (
          <g key={'y' + t}><line x1={g.l} x2={W - g.r} y1={y(t)} y2={y(t)} stroke="#E1E7EC" strokeWidth="1" />
            <text x={g.l - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10.5" fill="#5B6B85">{court(t)}</text></g>
        ))}
        {ticks(maxX).map(t => (
          <text key={'x' + t} x={x(t)} y={H - g.b + 15} textAnchor="middle" fontSize="10.5" fill="#5B6B85">{fmt(t)}</text>
        ))}
        <line x1={x(medV)} x2={x(medV)} y1={g.t} y2={H - g.b} stroke="#9AA9C2" strokeDasharray="4 3" />
        <line x1={g.l} x2={W - g.r} y1={y(medS)} y2={y(medS)} stroke="#9AA9C2" strokeDasharray="4 3" />
        <text x={W - g.r - 4} y={g.t + 12} textAnchor="end" fontSize="10" fill="#2563EB" fontWeight="600">Visites et ventes fortes</text>
        <text x={W - g.r - 4} y={H - g.b - 6} textAnchor="end" fontSize="10" fill="#B45309" fontWeight="600">Beaucoup de visites, peu de ventes</text>
        <text x={g.l + 4} y={g.t + 12} fontSize="10" fill="#087F5B" fontWeight="600">Ventes fortes, peu de visites</text>
        <text x={(g.l + W - g.r) / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#5B6B85">Visites réalisées dans le mois</text>
        <text x={14} y={(g.t + H - g.b) / 2} textAnchor="middle" fontSize="11" fill="#5B6B85" transform={`rotate(-90 14 ${(g.t + H - g.b) / 2})`}>{metrique === 'qte' ? 'Boîtes vendues' : 'Valeur vendue (F)'}</text>
        {zones.map(z => {
          const nc = z.signal === 'nonCouverte'
          return (
            <g key={z.zone} onMouseEnter={() => setSurvol(z.zone)} onMouseLeave={() => setSurvol(null)} style={{ cursor: 'default' }}>
              <circle cx={x(z.visites)} cy={y(val(z))} r="14" fill="transparent" />
              <circle cx={x(z.visites)} cy={y(val(z))} r={survol === z.zone ? 7 : 5.5}
                fill={nc ? '#FFFFFF' : z.signal === 'analyser' ? '#D97706' : '#087F5B'}
                stroke={nc ? '#B42318' : '#FFFFFF'} strokeWidth="2" />
              <text x={x(z.visites) + 8} y={y(val(z)) - 7} fontSize="10" fill="#172B4D" fontWeight="600">{z.zone}</text>
            </g>
          )
        })}
      </svg>
      {z0 && (
        <div className="absolute pointer-events-none bg-[#172B4D] text-white text-xs rounded-lg px-2.5 py-2 shadow-lg"
          style={{ left: `${(x(z0.visites) / W) * 100}%`, top: `${(y(val(z0)) / H) * 100}%`, transform: 'translate(-50%, calc(-100% - 12px))' }}>
          <p className="font-bold">{z0.zone}</p>
          <p>{fmtV(z0.visites)} visites · {fmt(z0.q)} boîtes</p>
          <p>{fmtF(z0.v)} · {z0.visites ? `${fmtV(z0.q / z0.visites)} boîtes/visite` : 'aucune visite'}</p>
        </div>
      )}
    </div></div>
  )
}

export default function VisitesVentes() {
  const [lignes, setLignes] = useState(null)
  const [mois, setMois] = useState('')
  const [metrique, setMetrique] = useState('qte')
  const [erreur, setErreur] = useState('')

  useEffect(() => {
    // Deux dernières années : assez pour choisir un mois et le comparer au précédent
    const an = new Date().getFullYear()
    rpcTout('mt_visites_ventes_zones', { p_debut: `${an - 2}-01-01`, p_fin: `${an}-12-31` }).then(({ data, error }) => {
      if (error) setErreur(error.message)
      const d = data || []
      setLignes(d)
      // Mois par défaut : le dernier qui a à la fois des ventes et des visites
      const avecLesDeux = [...new Set(d.filter(r => Number(r.quantite) > 0).map(r => r.mois))]
        .filter(m => d.some(r => r.mois === m && Number(r.visites) > 0)).sort()
      const avecVentes = [...new Set(d.filter(r => Number(r.quantite) > 0).map(r => r.mois))].sort()
      setMois(avecLesDeux.at(-1) || avecVentes.at(-1) || '')
    })
  }, [])

  const moisListe = useMemo(() => [...new Set((lignes || []).filter(r => Number(r.quantite) > 0).map(r => r.mois))].sort().reverse(), [lignes])

  const vue = useMemo(() => {
    if (!lignes || !mois) return null
    const prec = moisPrecedent(mois)
    const avant = Object.fromEntries(lignes.filter(r => r.mois === prec).map(r => [r.zone, r]))
    const zones = lignes.filter(r => r.mois === mois).map(r => ({
      zone: r.zone, visites: Number(r.visites), q: Number(r.quantite), v: Number(r.valeur), pharmacies: Number(r.pharmacies),
      delegues: r.delegues || [], avant: avant[r.zone] ? { visites: Number(avant[r.zone].visites), q: Number(avant[r.zone].quantite), v: Number(avant[r.zone].valeur) } : null,
    }))
    const val = (z) => (metrique === 'qte' ? z.q : z.v)
    const couvertes = zones.filter(z => z.delegues.length)
    const medV = mediane(couvertes.map(z => z.visites))
    const medS = mediane(couvertes.map(val))
    zones.forEach(z => {
      z.signal = !z.delegues.length ? 'nonCouverte'
        : z.visites > medV && val(z) < medS ? 'analyser'
        : z.visites > medV ? 'solide'
        : val(z) >= medS ? 'efficace' : 'faible'
    })
    const ordre = trierZones(zones.map(z => z.zone))
    zones.sort((a, b) => ordre.indexOf(a.zone) - ordre.indexOf(b.zone))
    const tot = zones.reduce((t, z) => ({ visites: t.visites + z.visites, q: t.q + z.q, v: t.v + z.v }), { visites: 0, q: 0, v: 0 })
    const totC = couvertes.reduce((t, z) => ({ visites: t.visites + z.visites, q: t.q + z.q }), { visites: 0, q: 0 })
    return { zones, medV, medS, tot, totC, nonCouvertes: zones.filter(z => z.signal === 'nonCouverte'), aAnalyser: zones.filter(z => z.signal === 'analyser') }
  }, [lignes, mois, metrique])

  if (!lignes) return <p className="text-[#087F5B] font-medium">Chargement…</p>
  if (erreur && !lignes.length) return <div className="bg-[#FDECEC] border border-[#F5C2C2] text-[#B42318] text-sm rounded-xl p-3">Le croisement n'a pas pu être chargé : {erreur}</div>
  if (!vue) return (
    <div className={`${card} p-8 text-center`}>
      <i className="ti ti-chart-dots-3 text-3xl text-[#5B6B85]"></i>
      <p className="text-sm font-semibold text-[#172B4D] mt-2">Pas encore de données à croiser</p>
      <p className="text-xs text-[#5B6B85] mt-1">Il faut des ventes importées et des zones attribuées aux délégués (onglet Délégués).</p>
    </div>
  )

  const sansVisites = vue.tot.visites === 0
  return (
    <div className="flex flex-col gap-5">
      {erreur && <div className="bg-[#FDECEC] border border-[#F5C2C2] text-[#B42318] text-sm rounded-xl p-3">{erreur}</div>}

      <div className="flex flex-wrap items-center gap-2">
        <select value={mois} onChange={e => setMois(e.target.value)}
          className="p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm font-semibold text-[#172B4D]">
          {moisListe.map(m => <option key={m} value={m}>{libMois(m)}</option>)}
        </select>
        <div className="bg-white border border-[#E1E7EC] rounded-xl p-1 flex">
          {[['qte', 'Boîtes'], ['val', 'FCFA']].map(([k, l]) => (
            <button key={k} onClick={() => setMetrique(k)}
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${metrique === k ? 'bg-[#087F5B] text-white' : 'text-[#5B6B85]'}`}>{l}</button>
          ))}
        </div>
        <p className="text-xs text-[#5B6B85] ml-auto">Visites réalisées du mois · ventes du même mois</p>
      </div>

      {sansVisites && (
        <div className="rounded-2xl bg-[#FEF6E7] border border-[#F6D9A8] p-4 text-sm text-[#172B4D] flex gap-3">
          <i className="ti ti-info-circle text-xl text-[#B45309]"></i>
          <span>Aucune visite réalisée en {libMois(mois).toLowerCase()} par des délégués ayant des zones attribuées. Choisissez un autre mois, ou attribuez les zones dans l'onglet <b>Délégués</b>.</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ['Visites réalisées', fmtV(vue.tot.visites), 'dans les zones attribuées', 'ti-walk', 'bg-[#EDF3FE] text-[#2563EB]'],
          ['Boîtes vendues', fmt(vue.tot.q), fmtF(vue.tot.v), 'ti-package', 'bg-[#EAF6F1] text-[#087F5B]'],
          ['Boîtes par visite', vue.totC.visites ? fmtV(Math.round((vue.totC.q / vue.totC.visites) * 10) / 10) : '—', 'zones couvertes seulement', 'ti-target-arrow', 'bg-[#F3EEFF] text-[#7C3AED]'],
          ['Zones à analyser', String(vue.aAnalyser.length), vue.nonCouvertes.length ? `+ ${vue.nonCouvertes.length} sans délégué` : 'toutes les zones sont couvertes', 'ti-alert-triangle', 'bg-[#FEF6E7] text-[#B45309]'],
        ].map(([l, v, s, ic, tone]) => (
          <div key={l} className={`${card} p-4`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-[#5B6B85] font-semibold">{l}</p>
              <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-[17px] ${tone}`}><i className={`ti ${ic}`}></i></span>
            </div>
            <p className="text-[24px] font-extrabold text-[#172B4D] leading-tight mt-1.5 whitespace-nowrap">{v}</p>
            <p className="text-xs text-[#5B6B85] mt-1">{s}</p>
          </div>
        ))}
      </div>

      <div className={`${card} p-4`}>
        <p className="text-sm font-bold text-[#172B4D]">Chaque zone : visites et ventes de {libMois(mois).toLowerCase()}</p>
        <p className="text-xs text-[#5B6B85] mb-2">Les lignes pointillées sont les médianes de l'agence. Point orange : beaucoup de visites, peu de ventes. Seules les zones suivies par un délégué y figurent.</p>
        {vue.zones.some(z => z.delegues.length)
          ? <Nuage zones={vue.zones.filter(z => z.delegues.length)} medV={vue.medV} medS={vue.medS} metrique={metrique} />
          : <p className="text-sm text-[#5B6B85] py-6 text-center">Aucune zone n'a encore de délégué : attribuez-les dans l'onglet Délégués.</p>}
        {vue.nonCouvertes.length > 0 && <p className="text-xs text-[#5B6B85] mt-2">Hors graphique, {vue.nonCouvertes.length} zone{vue.nonCouvertes.length > 1 ? 's' : ''} sans délégué : {vue.nonCouvertes.map(z => z.zone).join(', ')}.</p>}
      </div>

      <div className={`${card} overflow-hidden`}>
        <div className="p-4">
          <p className="text-sm font-bold text-[#172B4D]">Détail par zone</p>
          <p className="text-xs text-[#5B6B85]">Évolution par rapport à {libMois(moisPrecedent(mois)).toLowerCase()}. Un délégué qui suit plusieurs zones voit ses visites réparties entre elles.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="text-sm min-w-full">
            <thead><tr className="bg-[#F4F6F8] text-[#5B6B85] text-xs uppercase">
              <th className="text-left px-4 py-2">Zone</th><th className="text-left px-3 py-2">Délégués</th>
              <th className="text-right px-3 py-2">Visites</th><th className="text-right px-3 py-2">{metrique === 'qte' ? 'Boîtes' : 'Valeur'}</th>
              <th className="text-right px-3 py-2 whitespace-nowrap">Boîtes / visite</th><th className="text-right px-3 py-2">Pharm.</th>
              <th className="text-left px-4 py-2">Signal</th>
            </tr></thead>
            <tbody>
              {vue.zones.map(z => {
                const s = SIGNAUX[z.signal]
                return (
                  <tr key={z.zone} className="border-t border-[#F0F2F5] align-top">
                    <td className="px-4 py-2.5 font-semibold text-[#172B4D] whitespace-nowrap">{z.zone}</td>
                    <td className="px-3 py-2.5 text-xs text-[#5B6B85] max-w-[180px]">{z.delegues.join(', ') || '—'}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">{fmtV(z.visites)}<br /><Evo a={z.visites} b={z.avant?.visites} /></td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">{metrique === 'qte' ? fmt(z.q) : fmtF(z.v)}<br /><Evo a={metrique === 'qte' ? z.q : z.v} b={metrique === 'qte' ? z.avant?.q : z.avant?.v} /></td>
                    <td className="px-3 py-2.5 text-right">{z.visites ? fmtV(Math.round((z.q / z.visites) * 10) / 10) : '—'}</td>
                    <td className="px-3 py-2.5 text-right">{fmt(z.pharmacies)}</td>
                    <td className="px-4 py-2.5"><span className={`text-xs font-semibold px-2 py-1 rounded-full inline-flex items-center gap-1 whitespace-nowrap ${s.cls}`} title={s.aide}><i className={`ti ${s.icon}`}></i>{s.txt}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {(vue.aAnalyser.length > 0 || vue.nonCouvertes.length > 0) && (
        <div className={`${card} p-4`}>
          <p className="text-sm font-bold text-[#172B4D] mb-2">À regarder en priorité</p>
          <ul className="flex flex-col gap-1.5 text-sm text-[#172B4D]">
            {vue.aAnalyser.map(z => <li key={z.zone}><b>{z.zone}</b> : {fmtV(z.visites)} visites pour {fmt(z.q)} boîtes. {SIGNAUX.analyser.aide}</li>)}
            {vue.nonCouvertes.length > 0 && <li><b>{vue.nonCouvertes.length} zone{vue.nonCouvertes.length > 1 ? 's' : ''} sans délégué</b> ont vendu {fmt(vue.nonCouvertes.reduce((t, z) => t + z.q, 0))} boîtes : {[...vue.nonCouvertes].sort((a, b) => b.q - a.q).slice(0, 4).map(z => `${z.zone} (${fmt(z.q)})`).join(', ')}{vue.nonCouvertes.length > 4 ? '…' : ''} — à couvrir dans l'onglet Délégués.</li>}
          </ul>
        </div>
      )}
    </div>
  )
}