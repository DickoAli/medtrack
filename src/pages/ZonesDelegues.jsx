import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../supabase'
import { fmt, trierZones } from './ventesCalculs'

// Le manager indique quelles zones de ventes suit chaque délégué.
// Le délégué voit ensuite, dans son application, les ventes de ces zones seulement.

const card = 'bg-white rounded-2xl border border-[#E1E7EC]'
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()

export default function ZonesDelegues({ profile }) {
  const [delegues, setDelegues] = useState(null)
  const [zones, setZones] = useState([])
  const [affect, setAffect] = useState([])   // [{ delegate_id, zone }]
  const [ouvert, setOuvert] = useState(null)
  const [erreur, setErreur] = useState('')
  const [enCours, setEnCours] = useState(false)

  useEffect(() => {
    Promise.all([
      supabase.from('delegates').select('id, nom, prenom, zone').eq('agence_id', profile.agence_id).order('nom'),
      supabase.rpc('mt_zones_agence'),
      supabase.from('delegue_zones_ventes').select('delegate_id, zone').eq('agence_id', profile.agence_id),
    ]).then(([d, z, a]) => {
      const e = d.error || z.error || a.error
      if (e) setErreur(e.message)
      setDelegues(d.data || []); setZones(z.data || []); setAffect(a.data || [])
    })
  }, [profile.agence_id])

  const nomsZones = useMemo(() => trierZones(zones.map(z => z.zone)), [zones])
  const infoZone = useMemo(() => Object.fromEntries(zones.map(z => [z.zone, z])), [zones])
  const zonesDe = (id) => affect.filter(a => a.delegate_id === id).map(a => a.zone)

  // Proposition : la zone de la fiche du délégué, si elle existe dans les ventes
  const proposition = (d) => {
    if (zonesDe(d.id).length || !d.zone) return []
    const n = norm(d.zone)
    return nomsZones.filter(z => norm(z) === n || norm(z) === `COMMUNE ${n.replace(/^C(OM(MUNE)?)?\s*/, '')}`)
  }
  const propositions = (delegues || []).map(d => [d, proposition(d)]).filter(([, p]) => p.length)
  const nonCouvertes = nomsZones.filter(z => !affect.some(a => a.zone === z))

  const ajouter = async (delegateId, zone) => {
    if (affect.some(a => a.delegate_id === delegateId && a.zone === zone)) return true
    const { error } = await supabase.from('delegue_zones_ventes').insert({ agence_id: profile.agence_id, delegate_id: delegateId, zone })
    if (error) { setErreur(error.message); return false }
    setAffect(a => (a.some(x => x.delegate_id === delegateId && x.zone === zone) ? a : [...a, { delegate_id: delegateId, zone }])); return true
  }
  const retirer = async (delegateId, zone) => {
    const { error } = await supabase.from('delegue_zones_ventes').delete().eq('delegate_id', delegateId).eq('zone', zone)
    if (error) { setErreur(error.message); return }
    setAffect(a => a.filter(x => !(x.delegate_id === delegateId && x.zone === zone)))
  }
  const basculer = (id, z) => (zonesDe(id).includes(z) ? retirer(id, z) : ajouter(id, z))
  const validerTout = async () => {
    setEnCours(true)
    for (const [d, p] of propositions) for (const z of p) await ajouter(d.id, z)
    setEnCours(false)
  }

  if (!delegues) return <p className="text-[#087F5B] font-medium">Chargement…</p>

  return (
    <div className="flex flex-col gap-4">
      {erreur && (
        <div className="bg-[#FDECEC] border border-[#F5C2C2] text-[#B42318] text-sm rounded-xl p-3 flex gap-2">
          <i className="ti ti-alert-triangle text-lg"></i><span>Non enregistré : {erreur}</span>
        </div>
      )}

      <div className={`${card} p-4`}>
        <p className="text-sm font-bold text-[#172B4D]">Zones de ventes des délégués</p>
        <p className="text-sm text-[#5B6B85] mt-1">
          Chaque délégué voit, dans son application, les ventes des zones cochées ici : totaux du mois, produits et pharmacies.
          Il ne voit jamais les autres zones de l'agence.
        </p>
        {!nomsZones.length && <p className="text-sm text-[#B45309] mt-2">Aucune vente importée pour l'instant : les zones apparaîtront après le premier import.</p>}
      </div>

      {propositions.length > 0 && (
        <div className="rounded-2xl bg-[#EDF3FE] border border-[#C7D8FB] p-4 flex flex-wrap items-center gap-3">
          <i className="ti ti-sparkles text-xl text-[#2563EB]"></i>
          <p className="text-sm text-[#172B4D] flex-1 min-w-[200px]">
            <b>{propositions.length} proposition{propositions.length > 1 ? 's' : ''}</b> d'après la zone inscrite sur la fiche des délégués.
          </p>
          <button onClick={validerTout} disabled={enCours}
            className="bg-[#2563EB] text-white text-sm font-semibold px-3 py-2 rounded-xl disabled:opacity-60">
            {enCours ? 'Enregistrement…' : 'Tout valider'}
          </button>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {delegues.map(d => {
          const mes = zonesDe(d.id), prop = proposition(d)
          return (
            <div key={d.id} className={`${card} p-4`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[#172B4D] truncate">{d.prenom} {d.nom}</p>
                  <p className="text-xs text-[#5B6B85]">Zone sur la fiche : {d.zone || '—'}</p>
                </div>
                <button onClick={() => setOuvert(ouvert === d.id ? null : d.id)}
                  className="text-sm font-semibold text-[#087F5B] whitespace-nowrap flex items-center gap-1">
                  <i className={`ti ${ouvert === d.id ? 'ti-check' : 'ti-pencil'}`}></i>{ouvert === d.id ? 'Terminé' : 'Modifier'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {mes.map(z => <span key={z} className="text-xs font-semibold bg-[#EAF6F1] text-[#087F5B] px-2.5 py-1 rounded-full">{z}</span>)}
                {!mes.length && !prop.length && <span className="text-xs text-[#B45309]">Aucune zone : ce délégué ne voit pas de ventes.</span>}
                {!mes.length && prop.map(z => (
                  <button key={z} onClick={() => ajouter(d.id, z)}
                    className="text-xs font-semibold border border-dashed border-[#2563EB] text-[#2563EB] px-2.5 py-1 rounded-full">
                    Proposé : {z} · valider
                  </button>
                ))}
              </div>
              {ouvert === d.id && (
                <div className="mt-3 pt-3 border-t border-[#F0F2F5] flex flex-wrap gap-1.5">
                  {nomsZones.map(z => {
                    const on = mes.includes(z)
                    const autres = affect.filter(a => a.zone === z && a.delegate_id !== d.id).length
                    return (
                      <button key={z} onClick={() => basculer(d.id, z)}
                        className={`text-xs font-semibold px-2.5 py-1.5 rounded-full border ${on ? 'bg-[#087F5B] text-white border-[#087F5B]' : 'bg-white text-[#172B4D] border-[#E1E7EC]'}`}
                        title={`${fmt(infoZone[z]?.pharmacies)} pharmacies${autres ? ` · déjà suivie par ${autres} autre(s) délégué(s)` : ''}`}>
                        {on && <i className="ti ti-check mr-0.5"></i>}{z}{autres > 0 && !on && <span className="text-[#5B6B85] font-normal"> · {autres}</span>}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
        {!delegues.length && <p className="text-sm text-[#5B6B85]">Aucun délégué dans l'agence.</p>}
      </div>

      {nonCouvertes.length > 0 && delegues.length > 0 && (
        <div className={`${card} p-4`}>
          <p className="text-sm font-bold text-[#172B4D]">Zones suivies par aucun délégué ({nonCouvertes.length})</p>
          <p className="text-xs text-[#5B6B85] mt-0.5 mb-2">Leurs ventes restent visibles pour vous dans le tableau de bord.</p>
          <div className="flex flex-wrap gap-1.5">
            {nonCouvertes.map(z => <span key={z} className="text-xs bg-[#F4F6F8] text-[#5B6B85] px-2.5 py-1 rounded-full">{z} · {fmt(infoZone[z]?.pharmacies)} pharm.</span>)}
          </div>
        </div>
      )}
    </div>
  )
}