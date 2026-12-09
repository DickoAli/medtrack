import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../supabase'
import { NOMS_MOIS, fmt, fmtF, pct, rpcTout, grouper } from './ventesCalculs'

// Les ventes vues par le délégué : seulement les zones que son manager lui a attribuées.
// - CarteVentes : petit encart sur l'accueil
// - MesVentes   : page complète (totaux, produits, pharmacies)

const libMois = (m) => (m ? `${NOMS_MOIS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : '')
const moisPrecedent = (m) => {
  const [a, mm] = m.split('-').map(Number)
  return mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, '0')}`
}
const finDeMois = (m) => { const [a, mm] = m.split('-').map(Number); return new Date(Date.UTC(a, mm, 0)).toISOString().slice(0, 10) }
const dateMaj = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—')
const somme = (rows) => rows.reduce((s, r) => ({ q: s.q + Number(r.quantite), v: s.v + Number(r.valeur) }), { q: 0, v: 0 })

function Evo({ a, b }) {
  const p = pct(a, b)
  if (p === null) return null
  return <span className={`text-xs font-bold ${p >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'}`}>
    <i className={`ti ${p >= 0 ? 'ti-trending-up' : 'ti-trending-down'}`}></i> {p >= 0 ? '+' : ''}{p} % vs mois préc.</span>
}

// ---------------------------------------------------------------------------
// Encart d'accueil
// ---------------------------------------------------------------------------
export function CarteVentes({ onOpen }) {
  const [etat, setEtat] = useState(null)
  useEffect(() => {
    (async () => {
      const { data: info } = await supabase.rpc('mt_mes_ventes_info')
      const i = (Array.isArray(info) ? info[0] : info) || {}
      if (!i.zones?.length || !i.dernier_mois) { setEtat({ ...i, vide: true }); return }
      const prec = moisPrecedent(i.dernier_mois)
      const { data } = await rpcTout('mt_mes_ventes', { p_debut: `${prec}-01`, p_fin: finDeMois(i.dernier_mois) })
      const rows = data || []
      setEtat({ ...i, cur: somme(rows.filter(r => r.mois === i.dernier_mois)), prev: somme(rows.filter(r => r.mois === prec)) })
    })()
  }, [])
  if (!etat) return null
  return (
    <button onClick={onOpen} className="w-full bg-white rounded-2xl p-4 border border-[#E1E7EC] text-left active:bg-[#F4F7F9]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[#172B4D] flex items-center gap-1.5"><i className="ti ti-building-store text-[#087F5B]"></i>Ventes de ma zone</p>
        <i className="ti ti-chevron-right text-[#98A2B3]"></i>
      </div>
      {etat.vide ? (
        <p className="text-xs text-[#5B6B85] mt-1.5">{etat.zones?.length ? 'Pas encore de ventes importées.' : 'Votre manager n\'a pas encore indiqué vos zones de ventes.'}</p>
      ) : (
        <>
          <div className="flex items-baseline gap-2 mt-1.5 flex-wrap">
            <span className="text-xl font-bold text-[#172B4D]">{fmt(etat.cur.q)}</span>
            <span className="text-sm text-[#5B6B85]">boîtes · {libMois(etat.dernier_mois).toLowerCase()}</span>
          </div>
          <div className="flex items-center justify-between gap-2 mt-1 flex-wrap">
            <Evo a={etat.cur.q} b={etat.prev.q} />
            <span className="text-[11px] text-[#5B6B85]">Mis à jour le {dateMaj(etat.derniere_maj)}</span>
          </div>
        </>
      )}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Page complète
// ---------------------------------------------------------------------------
export default function MesVentes({ onBack }) {
  const [info, setInfo] = useState(null)
  const [rows, setRows] = useState([])
  const [mois, setMois] = useState('')
  const [metrique, setMetrique] = useState('qte')
  const [pharmas, setPharmas] = useState(null)
  const [rech, setRech] = useState('')
  const [ouverte, setOuverte] = useState(null)
  const [erreur, setErreur] = useState('')

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('mt_mes_ventes_info')
      if (error) { setErreur(error.message); setInfo({}); return }
      const i = (Array.isArray(data) ? data[0] : data) || {}
      setInfo(i)
      if (!i.zones?.length || !i.dernier_mois) return
      // 13 derniers mois, pour le sélecteur et l'évolution
      const [a, m] = i.dernier_mois.split('-').map(Number)
      const r = await rpcTout('mt_mes_ventes', { p_debut: `${a - 1}-${String(m).padStart(2, '0')}-01`, p_fin: finDeMois(i.dernier_mois) })
      if (r.error) setErreur(r.error.message)
      setRows(r.data || []); setMois(i.dernier_mois)
    })()
  }, [])

  useEffect(() => {
    if (!mois) return
    setPharmas(null); setOuverte(null)
    rpcTout('mt_mes_ventes_pharmacies', { p_debut: `${mois}-01`, p_fin: finDeMois(mois) }).then(({ data, error }) => {
      if (error) setErreur(error.message)
      setPharmas(data || [])
    })
  }, [mois])

  const moisListe = useMemo(() => [...new Set(rows.map(r => r.mois))].sort().reverse(), [rows])
  const cur = rows.filter(r => r.mois === mois)
  const prev = rows.filter(r => r.mois === moisPrecedent(mois || '2000-01'))
  const t = somme(cur), tp = somme(prev)
  const val = (x) => (metrique === 'qte' ? x.q : x.v)
  const aff = (x) => (metrique === 'qte' ? fmt(x) : fmtF(x))
  const produits = Object.entries(grouper(cur, 'produit')).sort((a, b) => val(b[1]) - val(a[1])).slice(0, 10)
  const parZone = Object.entries(grouper(cur, 'zone')).sort((a, b) => val(b[1]) - val(a[1]))

  // Pharmacies : total et produits achetés
  const listePharmas = useMemo(() => {
    const m = {}
    ;(pharmas || []).forEach(r => {
      const p = (m[r.pharmacie] ||= { nom: r.pharmacie, ville: r.ville, zone: r.zone, q: 0, v: 0, produits: [] })
      p.q += Number(r.quantite); p.v += Number(r.valeur); p.produits.push(r)
    })
    const q = rech.trim().toUpperCase()
    return Object.values(m)
      .filter(p => !q || p.nom.toUpperCase().includes(q) || (p.ville || '').toUpperCase().includes(q) || p.produits.some(x => x.produit.toUpperCase().includes(q)))
      .sort((a, b) => val(b) - val(a))
  }, [pharmas, rech, metrique])

  const entete = (
    <div className="flex items-center gap-3 mb-1">
      <button onClick={onBack} aria-label="Retour" className="w-9 h-9 rounded-xl bg-white border border-[#E1E7EC] flex items-center justify-center text-[#172B4D]">
        <i className="ti ti-arrow-left"></i>
      </button>
      <div>
        <h2 className="text-lg font-bold text-[#172B4D] leading-tight">Ventes de ma zone</h2>
        {info?.derniere_maj && <p className="text-xs text-[#5B6B85]">Mis à jour le {dateMaj(info.derniere_maj)}</p>}
      </div>
    </div>
  )

  if (!info) return <div className="min-h-screen bg-[#F4F7F9] p-4">{entete}<p className="text-[#087F5B] font-medium mt-4">Chargement…</p></div>
  if (!info.zones?.length) return (
    <div className="min-h-screen bg-[#F4F7F9] p-4">{entete}
      <div className="bg-white rounded-2xl border border-[#E1E7EC] p-6 text-center mt-4">
        <i className="ti ti-map-pin-off text-3xl text-[#5B6B85]"></i>
        <p className="text-sm font-semibold text-[#172B4D] mt-2">Aucune zone de ventes attribuée</p>
        <p className="text-xs text-[#5B6B85] mt-1">Demandez à votre manager d'indiquer vos zones dans « Ventes grossistes → Délégués ».</p>
        {erreur && <p className="text-xs text-[#B42318] mt-2">{erreur}</p>}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#F4F7F9] p-4 pb-10 flex flex-col gap-4 max-w-[640px] mx-auto">
      {entete}
      {erreur && <div className="bg-[#FDECEC] text-[#B42318] text-sm rounded-xl p-3">{erreur}</div>}

      <div className="flex flex-wrap gap-1.5">
        {info.zones.map(z => <span key={z} className="text-xs font-semibold bg-[#EAF6F1] text-[#087F5B] px-2.5 py-1 rounded-full"><i className="ti ti-map-pin"></i> {z}</span>)}
      </div>

      <div className="flex gap-2">
        <select value={mois} onChange={e => setMois(e.target.value)}
          className="flex-1 p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm font-semibold text-[#172B4D]">
          {moisListe.map(m => <option key={m} value={m}>{libMois(m)}</option>)}
          {!moisListe.length && <option value="">Aucune vente</option>}
        </select>
        <div className="bg-white border border-[#E1E7EC] rounded-xl p-1 flex">
          {[['qte', 'Boîtes'], ['val', 'FCFA']].map(([k, l]) => (
            <button key={k} onClick={() => setMetrique(k)}
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${metrique === k ? 'bg-[#087F5B] text-white' : 'text-[#5B6B85]'}`}>{l}</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white rounded-2xl p-4 border border-[#E1E7EC]">
          <p className="text-xs text-[#5B6B85] font-semibold">Boîtes vendues</p>
          <p className="text-2xl font-extrabold text-[#172B4D] mt-1">{fmt(t.q)}</p>
          <Evo a={t.q} b={tp.q} />
        </div>
        <div className="bg-white rounded-2xl p-4 border border-[#E1E7EC]">
          <p className="text-xs text-[#5B6B85] font-semibold">Valeur</p>
          <p className="text-lg font-extrabold text-[#172B4D] mt-1.5 whitespace-nowrap">{fmtF(t.v)}</p>
          <p className="text-xs text-[#5B6B85]">{pharmas ? `${new Set(pharmas.map(p => p.pharmacie)).size} pharmacies clientes` : ' '}</p>
        </div>
      </div>

      {parZone.length > 1 && (
        <div className="bg-white rounded-2xl p-4 border border-[#E1E7EC]">
          <p className="text-sm font-bold text-[#172B4D] mb-2">Par zone</p>
          {parZone.map(([z, x]) => (
            <div key={z} className="flex justify-between text-sm py-1"><span className="text-[#172B4D]">{z}</span><b className="text-[#172B4D]">{aff(val(x))}</b></div>
          ))}
        </div>
      )}

      <div className="bg-white rounded-2xl p-4 border border-[#E1E7EC]">
        <p className="text-sm font-bold text-[#172B4D] mb-3 flex items-center gap-1.5"><i className="ti ti-pill text-[#087F5B]"></i>Produits les plus vendus</p>
        {!produits.length && <p className="text-sm text-[#5B6B85]">Aucune vente ce mois-ci dans vos zones.</p>}
        <div className="flex flex-col gap-2.5">
          {produits.map(([p, x], i) => {
            const max = val(produits[0][1]) || 1
            return (
              <div key={p} className="min-w-0">
                <div className="flex justify-between gap-2 text-sm">
                  <span className="truncate min-w-0 text-[#172B4D]"><b className="text-[#5B6B85] mr-1">{i + 1}</b>{p}</span>
                  <b className="text-[#172B4D] whitespace-nowrap">{aff(val(x))}</b>
                </div>
                <p className="text-[11px] text-[#5B6B85]">{x.labo}</p>
                <div className="h-1.5 bg-[#F0F2F5] rounded-full mt-1"><div className="h-1.5 rounded-full bg-[#5FB89B]" style={{ width: `${(val(x) / max) * 100}%` }} /></div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E1E7EC] overflow-hidden">
        <div className="p-4 pb-3">
          <p className="text-sm font-bold text-[#172B4D] flex items-center gap-1.5"><i className="ti ti-building-store text-[#087F5B]"></i>Ventes par pharmacie</p>
          <p className="text-xs text-[#5B6B85]">Touchez une pharmacie pour voir ses produits</p>
          <div className="relative mt-3">
            <i className="ti ti-search absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3]"></i>
            <input value={rech} onChange={e => setRech(e.target.value)} placeholder="Pharmacie, produit, ville…"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#E1E7EC] text-sm" />
          </div>
        </div>
        {!pharmas && <p className="px-4 pb-4 text-sm text-[#087F5B]">Chargement…</p>}
        {pharmas && !listePharmas.length && <p className="px-4 pb-4 text-sm text-[#5B6B85]">Aucune pharmacie.</p>}
        {listePharmas.slice(0, 200).map(p => (
          <div key={p.nom} className="border-t border-[#F0F2F5]">
            <button onClick={() => setOuverte(ouverte === p.nom ? null : p.nom)} className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left active:bg-[#F4F7F9]">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[#172B4D] truncate">{p.nom}</span>
                <span className="block text-xs text-[#5B6B85]">{p.ville || p.zone} · {p.produits.length} produit{p.produits.length > 1 ? 's' : ''}</span>
              </span>
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <b className="text-sm text-[#172B4D]">{aff(val(p))}</b>
                <i className={`ti ${ouverte === p.nom ? 'ti-chevron-up' : 'ti-chevron-down'} text-[#98A2B3]`}></i>
              </span>
            </button>
            {ouverte === p.nom && (
              <div className="px-4 pb-3 flex flex-col gap-1">
                {[...p.produits].sort((a, b) => b.quantite - a.quantite).map(x => (
                  <div key={x.produit + x.laboratoire} className="flex justify-between gap-2 text-xs bg-[#F4F7F9] rounded-lg px-2.5 py-1.5">
                    <span className="min-w-0 truncate text-[#172B4D]">{x.produit} <span className="text-[#5B6B85]">· {x.laboratoire}</span></span>
                    <b className="text-[#172B4D] whitespace-nowrap">{metrique === 'qte' ? fmt(x.quantite) : fmtF(x.valeur)}</b>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {listePharmas.length > 200 && <p className="px-4 py-3 text-xs text-[#5B6B85] border-t border-[#F0F2F5]">200 premières pharmacies affichées : utilisez la recherche.</p>}
      </div>
    </div>
  )
}