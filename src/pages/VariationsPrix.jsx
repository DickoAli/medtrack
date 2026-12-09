import { useState, useEffect, useMemo } from 'react'
import * as XLSX from 'xlsx'
import { supabase } from '../supabase'
import { fmt, rpcTout } from './ventesCalculs'

// Super Admin : variations de prix entre deux catalogues d'un même grossiste.

const card = 'bg-white rounded-2xl border border-[#E1E7EC]'
const champ = 'w-full p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm text-[#172B4D]'
const STATUTS = {
  hausse: { l: 'Hausses', un: 'Hausse', icon: 'ti-trending-up', tone: 'text-[#B42318] bg-[#FDECEC]' },
  baisse: { l: 'Baisses', un: 'Baisse', icon: 'ti-trending-down', tone: 'text-[#087F5B] bg-[#EAF6F1]' },
  nouveau: { l: 'Nouveaux produits', un: 'Nouveau', icon: 'ti-sparkles', tone: 'text-[#2563EB] bg-[#EDF3FE]' },
  retire: { l: 'Produits retirés', un: 'Retiré', icon: 'ti-archive', tone: 'text-[#5B6B85] bg-[#F4F6F8]' },
}
const pctTxt = (x) => (x === null || x === undefined ? '—' : `${x > 0 ? '+' : ''}${String(x).replace('.', ',')} %`)
const signe = (n) => (n > 0 ? `+${fmt(n)}` : fmt(n))
const dateFr = (d) => new Date(d + 'T00:00:00').toLocaleDateString('fr-FR')

export default function VariationsPrix() {
  const [catalogues, setCatalogues] = useState(null)
  const [grossiste, setGrossiste] = useState('')
  const [avant, setAvant] = useState('')
  const [apres, setApres] = useState('')
  const [lignes, setLignes] = useState(null)
  const [statut, setStatut] = useState('hausse')
  const [labo, setLabo] = useState('')
  const [rech, setRech] = useState('')
  const [vendus, setVendus] = useState(false)
  const [erreur, setErreur] = useState('')

  useEffect(() => {
    supabase.from('catalogues_grossiste').select('id, libelle, date_effet, nb_produits, grossiste_ref_id, grossistes_ref(nom)')
      .order('date_effet', { ascending: false })
      .then(({ data, error }) => {
        if (error) setErreur(error.message)
        const c = data || []
        setCatalogues(c)
        if (c.length) setGrossiste(c[0].grossiste_ref_id)
      })
  }, [])

  const duGrossiste = useMemo(() => (catalogues || []).filter(c => c.grossiste_ref_id === grossiste), [catalogues, grossiste])
  const grossistes = useMemo(() => {
    const m = {}; (catalogues || []).forEach(c => { m[c.grossiste_ref_id] = c.grossistes_ref?.nom || '—' }); return Object.entries(m)
  }, [catalogues])

  // Par défaut : les deux catalogues les plus récents du grossiste
  useEffect(() => {
    setApres(duGrossiste[0]?.id || ''); setAvant(duGrossiste[1]?.id || '')
  }, [duGrossiste])

  useEffect(() => {
    if (!avant || !apres || avant === apres) { setLignes(null); return }
    setLignes(undefined)
    rpcTout('mt_variations_prix', { p_avant: avant, p_apres: apres }).then(({ data, error }) => {
      if (error) setErreur(error.message)
      setLignes(data || [])
    })
  }, [avant, apres])

  const catA = duGrossiste.find(c => c.id === avant), catB = duGrossiste.find(c => c.id === apres)
  const resume = useMemo(() => {
    const r = Object.fromEntries(Object.keys(STATUTS).map(k => [k, { n: 0, pcts: [], impact: 0, vendus: 0 }]))
    ;(lignes || []).forEach(l => {
      const x = r[l.statut]; if (!x) return
      x.n++; if (l.ecart_pct != null) x.pcts.push(Number(l.ecart_pct)); x.impact += Number(l.impact || 0); if (Number(l.boites_12m) > 0) x.vendus++
    })
    Object.values(r).forEach(x => { x.moy = x.pcts.length ? Math.round((x.pcts.reduce((a, b) => a + b, 0) / x.pcts.length) * 10) / 10 : null })
    return r
  }, [lignes])
  const labos = useMemo(() => [...new Set((lignes || []).map(l => l.laboratoire || '(sans labo)'))].sort(), [lignes])
  const filtres = useMemo(() => {
    const q = rech.trim().toUpperCase()
    return (lignes || []).filter(l => l.statut === statut && (!labo || (l.laboratoire || '(sans labo)') === labo)
      && (!vendus || Number(l.boites_12m) > 0) && (!q || l.designation.toUpperCase().includes(q)))
      .sort((a, b) => Math.abs(Number(b.impact || 0)) - Math.abs(Number(a.impact || 0)) || Math.abs(Number(b.ecart_pct || 0)) - Math.abs(Number(a.ecart_pct || 0)))
  }, [lignes, statut, labo, rech, vendus])

  const exporter = () => {
    const wb = XLSX.utils.book_new()
    const entete = [[`Variations de prix ${catA?.grossistes_ref?.nom || ''} : ${catA?.libelle} → ${catB?.libelle}`], [`Édité le ${new Date().toLocaleDateString('fr-FR')} · boîtes vendues sur les 12 derniers mois importés, toutes agences`], []]
    const resumeRows = Object.entries(STATUTS).map(([k, s]) => [s.l, resume[k].n, resume[k].moy != null ? `${resume[k].moy} %` : '', Math.round(resume[k].impact) || ''])
    const ws0 = XLSX.utils.aoa_to_sheet([...entete, ['', 'Produits', 'Variation moyenne', 'Impact sur 12 mois (F)'], ...resumeRows])
    ws0['!cols'] = [{ wch: 26 }, { wch: 12 }, { wch: 18 }, { wch: 22 }]
    XLSX.utils.book_append_sheet(wb, ws0, 'Résumé')
    Object.entries(STATUTS).forEach(([k, s]) => {
      const rows = (lignes || []).filter(l => l.statut === k).map(l => ({
        'Désignation': l.designation, Laboratoire: l.laboratoire || '',
        [`Prix ${catA?.libelle || 'avant'} (F)`]: l.prix_avant == null ? '' : Math.round(Number(l.prix_avant)),
        [`Prix ${catB?.libelle || 'après'} (F)`]: l.prix_apres == null ? '' : Math.round(Number(l.prix_apres)),
        'Écart (F)': l.ecart == null ? '' : Math.round(Number(l.ecart)),
        'Écart (%)': l.ecart_pct == null ? '' : Number(l.ecart_pct),
        'Boîtes 12 mois': Number(l.boites_12m),
        'Impact 12 mois (F)': l.impact == null ? '' : Math.round(Number(l.impact)),
      }))
      if (!rows.length) return
      const ws = XLSX.utils.json_to_sheet(rows)
      ws['!cols'] = [{ wch: 46 }, { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 13 }, { wch: 16 }]
      ws['!autofilter'] = { ref: ws['!ref'] }
      XLSX.utils.book_append_sheet(wb, ws, s.l.slice(0, 31))
    })
    XLSX.writeFile(wb, `Variations_prix_${(catA?.libelle || '').replace(/\W+/g, '_')}_${(catB?.libelle || '').replace(/\W+/g, '_')}.xlsx`)
  }

  if (!catalogues) return <p className="text-[#087F5B] font-medium">Chargement…</p>

  return (
    <div className="flex flex-col gap-5">
      {erreur && <div className="bg-[#FDECEC] border border-[#F5C2C2] text-[#B42318] text-sm rounded-xl p-3">Erreur : {erreur}</div>}

      <div className={`${card} p-4 flex flex-col gap-3`}>
        <p className="font-bold text-[#172B4D]">Comparer deux catalogues</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-semibold text-[#5B6B85] uppercase tracking-wide">Grossiste</label>
            <select className={`${champ} mt-1`} value={grossiste} onChange={e => setGrossiste(e.target.value)}>
              {grossistes.map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
            </select>
          </div>
          {[['Ancien catalogue', avant, setAvant], ['Nouveau catalogue', apres, setApres]].map(([l, v, set]) => (
            <div key={l}>
              <label className="text-xs font-semibold text-[#5B6B85] uppercase tracking-wide">{l}</label>
              <select className={`${champ} mt-1`} value={v} onChange={e => set(e.target.value)}>
                <option value="">—</option>
                {duGrossiste.map(c => <option key={c.id} value={c.id}>{c.libelle} · {dateFr(c.date_effet)}</option>)}
              </select>
            </div>
          ))}
        </div>
        {duGrossiste.length < 2 && <p className="text-sm text-[#B45309]">Il faut au moins deux catalogues de ce grossiste. Déposez le nouveau dans l'onglet Catalogues.</p>}
        {avant && apres && avant === apres && <p className="text-sm text-[#B45309]">Choisissez deux catalogues différents.</p>}
      </div>

      {lignes === undefined && <p className="text-[#087F5B] font-medium">Comparaison en cours…</p>}

      {lignes && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {Object.entries(STATUTS).map(([k, s]) => (
              <button key={k} onClick={() => setStatut(k)}
                className={`${card} p-4 text-left transition ${statut === k ? 'ring-2 ring-[#087F5B] border-transparent' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-[#5B6B85] font-semibold">{s.l}</p>
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-[17px] ${s.tone}`}><i className={`ti ${s.icon}`}></i></span>
                </div>
                <p className="text-[24px] font-extrabold text-[#172B4D] leading-tight mt-1.5">{fmt(resume[k].n)}</p>
                <p className="text-xs text-[#5B6B85] mt-1">
                  {k === 'hausse' || k === 'baisse'
                    ? `${pctTxt(resume[k].moy)} en moyenne · ${resume[k].vendus} vendu${resume[k].vendus > 1 ? 's' : ''}`
                    : `${resume[k].vendus} vendu${resume[k].vendus > 1 ? 's' : ''} sur 12 mois`}
                </p>
              </button>
            ))}
          </div>

          {(resume.hausse.impact !== 0 || resume.baisse.impact !== 0) && (
            <div className="rounded-2xl bg-[#EDF3FE] border border-[#C7D8FB] p-4 text-sm text-[#172B4D] flex gap-3">
              <i className="ti ti-calculator text-xl text-[#2563EB]"></i>
              <span>Aux volumes des 12 derniers mois importés, les nouveaux prix changent la valeur des ventes de <b>{signe(Math.round(resume.hausse.impact + resume.baisse.impact))} F</b> ({signe(Math.round(resume.hausse.impact))} F de hausses, {signe(Math.round(resume.baisse.impact))} F de baisses). Les ventes des mois couverts par le nouveau catalogue sont déjà revalorisées.</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <i className="ti ti-search absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3]"></i>
              <input className={`${champ} pl-9`} placeholder="Rechercher un produit…" value={rech} onChange={e => setRech(e.target.value)} />
            </div>
            <select className={`${champ} max-w-[240px]`} value={labo} onChange={e => setLabo(e.target.value)}>
              <option value="">Tous les laboratoires ({labos.length})</option>
              {labos.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
            <label className="text-sm text-[#172B4D] flex items-center gap-2 bg-white border border-[#E1E7EC] rounded-xl px-3 py-2.5">
              <input type="checkbox" checked={vendus} onChange={e => setVendus(e.target.checked)} /> Seulement les produits vendus
            </label>
            <button onClick={exporter} className="bg-[#172B4D] text-white text-sm font-semibold px-3 py-2.5 rounded-xl flex items-center gap-1.5">
              <i className="ti ti-file-spreadsheet"></i>Exporter
            </button>
          </div>

          <div className={`${card} overflow-hidden`}>
            <div className="px-4 py-3 text-sm font-bold text-[#172B4D] border-b border-[#F0F2F5]">
              {STATUTS[statut].l} · {fmt(filtres.length)} produit{filtres.length > 1 ? 's' : ''}
              <span className="font-normal text-[#5B6B85]"> · classés par impact sur les ventes</span>
            </div>
            <div className="overflow-x-auto">
              <table className="text-sm min-w-full">
                <thead><tr className="bg-[#F4F6F8] text-[#5B6B85] text-xs uppercase">
                  <th className="text-left px-4 py-2">Produit</th>
                  <th className="text-right px-3 py-2 whitespace-nowrap">{catA?.libelle || 'Avant'}</th>
                  <th className="text-right px-3 py-2 whitespace-nowrap">{catB?.libelle || 'Après'}</th>
                  <th className="text-right px-3 py-2">Écart</th>
                  <th className="text-right px-3 py-2 whitespace-nowrap">Boîtes 12 mois</th>
                  <th className="text-right px-4 py-2">Impact</th>
                </tr></thead>
                <tbody>
                  {filtres.slice(0, 300).map(l => (
                    <tr key={l.designation} className="border-t border-[#F0F2F5]">
                      <td className="px-4 py-2"><p className="text-[#172B4D] font-medium">{l.designation}</p><p className="text-xs text-[#5B6B85]">{l.laboratoire || 'sans labo'}</p></td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{l.prix_avant == null ? '—' : `${fmt(l.prix_avant)} F`}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap font-semibold">{l.prix_apres == null ? '—' : `${fmt(l.prix_apres)} F`}</td>
                      <td className={`px-3 py-2 text-right whitespace-nowrap font-bold ${Number(l.ecart) > 0 ? 'text-[#B42318]' : Number(l.ecart) < 0 ? 'text-[#087F5B]' : 'text-[#5B6B85]'}`}>
                        {l.ecart == null ? '—' : <>{signe(l.ecart)} F<br /><span className="text-xs font-semibold">{pctTxt(l.ecart_pct)}</span></>}
                      </td>
                      <td className="px-3 py-2 text-right">{Number(l.boites_12m) ? fmt(l.boites_12m) : '—'}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">{l.impact == null || Number(l.impact) === 0 ? '—' : `${signe(Math.round(l.impact))} F`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filtres.length && <p className="px-4 py-6 text-sm text-[#5B6B85] text-center">Aucun produit.</p>}
              {filtres.length > 300 && <p className="px-4 py-3 text-xs text-[#5B6B85] text-center border-t border-[#F0F2F5]">300 premiers sur {fmt(filtres.length)} : affinez avec la recherche ou le labo, ou exportez la liste complète.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  )
}