import { useState, useEffect } from 'react'
import { supabase } from '../supabase'

// Alertes de l'agence. Chaque alerte porte une « clé anti-doublon » (dedup_key) :
// relancer l'analyse ne crée jamais deux fois la même alerte, et une alerte
// écartée par le manager (dismissed) ne revient pas.
// Nécessite le script fix_notifications.sql.

const TYPES = {
  suspicious_visit: { icon: 'ti-shield-x', color: '#DC2626', bg: '#FDEDED' },
  missed_visit: { icon: 'ti-calendar-x', color: '#B45309', bg: '#FEF6E7' },
  objective_alert: { icon: 'ti-flag-2', color: '#2563EB', bg: '#EDF3FE' },
  high_priority_stale: { icon: 'ti-user-exclamation', color: '#DC2626', bg: '#FDEDED' },
  new_campaign: { icon: 'ti-target', color: '#087F5B', bg: '#EAF6F1' },
  sync_complete: { icon: 'ti-circle-check', color: '#15803D', bg: '#F0FDF4' },
}

// Les anciennes alertes avaient un emoji en tête de titre : on le retire à l'affichage
const cleanTitle = (s) => (s || '').replace(/^[^\p{L}\p{N}]+/u, '')

export default function Notifications({ onBack, profile }) {
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)

  useEffect(() => {
    fetchNotifications()
    // Analyse automatique à chaque ouverture ; le bouton permet de la relancer.
    generateNotifications()
  }, [])

  const fetchNotifications = async () => {
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('agence_id', profile.agence_id)
      .eq('dismissed', false)
      .order('created_at', { ascending: false })
      .limit(50)
    setNotifications(data || [])
    setLoading(false)
  }

  const generateNotifications = async () => {
    setGenerating(true)
    const now = new Date()
    const today = now.toISOString().slice(0, 10)
    const mois = today.slice(0, 7)
    const debutMois = `${mois}-01`
    const il_y_a_24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const il_y_a_30j = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    const joursRestants = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate()

    // Toutes les lectures en une fois (au lieu d'une requête par délégué ou par cible)
    const [
      { data: suspectes }, { data: manquees }, { data: objectifs },
      { data: realiseesMois }, { data: prioriteA }, { data: realisees30j }, { data: moisVentes },
    ] = await Promise.all([
      supabase.from('visites').select('id, confidence_score, delegates(nom, prenom)')
        .eq('agence_id', profile.agence_id).eq('confidence_status', 'suspicious').gte('created_at', il_y_a_24h),
      supabase.from('visit_plans').select('id, planned_date, delegates(nom, prenom), healthcare_professionals(nom, prenom)')
        .eq('agence_id', profile.agence_id).eq('statut', 'pending').lt('planned_date', today),
      supabase.from('objectifs').select('delegate_id, objectif_visites, delegates(nom, prenom)')
        .eq('agence_id', profile.agence_id).eq('mois', mois),
      supabase.from('visites').select('delegate_id')
        .eq('agence_id', profile.agence_id).eq('statut', 'Réalisée').gte('created_at', debutMois),
      // Priorité figée sur le portefeuille au moment de l'affectation
      supabase.from('delegate_portfolios')
        .select('id, delegates(nom, prenom), commercial_targets(healthcare_professional_id, healthcare_professionals(nom, prenom))')
        .eq('agence_id', profile.agence_id).eq('is_active', true).eq('priority', 'A'),
      supabase.from('visites').select('healthcare_professional_id')
        .eq('agence_id', profile.agence_id).eq('statut', 'Réalisée').gte('created_at', il_y_a_30j),
      // Mois de ventes grossistes importés (pour annoncer un bilan annuel complet)
      supabase.rpc('mt_ventes_mois'),
    ])

    const base = { agence_id: profile.agence_id, user_id: profile.id, is_read: false }
    const rows = []

    for (const v of suspectes || []) {
      rows.push({ ...base, type: 'suspicious_visit', dedup_key: `suspicious_visit:${v.id}`,
        title: 'Visite suspecte détectée',
        body: `${v.delegates?.prenom || ''} ${v.delegates?.nom || ''} — score ${v.confidence_score} pts`,
        data: { visit_id: v.id } })
    }

    for (const v of manquees || []) {
      rows.push({ ...base, type: 'missed_visit', dedup_key: `missed_visit:${v.id}`,
        title: 'Visite planifiée non réalisée',
        body: `${v.delegates?.prenom || ''} ${v.delegates?.nom || ''} devait visiter ${v.healthcare_professionals?.prenom || ''} ${v.healthcare_professionals?.nom || ''} le ${new Date(v.planned_date).toLocaleDateString('fr-FR')}`,
        data: { visit_plan_id: v.id } })
    }

    const parDelegue = {}
    for (const v of realiseesMois || []) parDelegue[v.delegate_id] = (parDelegue[v.delegate_id] || 0) + 1
    for (const o of objectifs || []) {
      const fait = parDelegue[o.delegate_id] || 0
      const progress = o.objectif_visites > 0 ? Math.round((fait / o.objectif_visites) * 100) : 100
      if (progress < 50 && joursRestants < 10) {
        rows.push({ ...base, type: 'objective_alert', dedup_key: `objective_alert:${o.delegate_id}:${mois}`,
          title: 'Objectif en retard',
          body: `${o.delegates?.prenom || ''} ${o.delegates?.nom || ''} — ${fait}/${o.objectif_visites} visites (${progress} %) · ${joursRestants} jour(s) restant(s)`,
          data: { delegate_id: o.delegate_id } })
      }
    }

    const visitesRecentes = new Set((realisees30j || []).map(v => v.healthcare_professional_id).filter(Boolean))
    for (const p of prioriteA || []) {
      const hpId = p.commercial_targets?.healthcare_professional_id
      const pro = p.commercial_targets?.healthcare_professionals
      if (!hpId || visitesRecentes.has(hpId)) continue
      rows.push({ ...base, type: 'high_priority_stale', dedup_key: `high_priority_stale:${p.id}:${mois}`,
        title: 'Cible prioritaire sans visite',
        body: `${pro?.prenom || ''} ${pro?.nom || ''} · priorité A · ${p.delegates?.prenom || ''} ${p.delegates?.nom || ''} — aucune visite depuis 30 jours`,
        data: { portfolio_id: p.id, healthcare_professional_id: hpId } })
    }

    // Bilan annuel : dès que les 12 mois d'une année sont importés
    const moisParAnnee = {}
    for (const m of moisVentes || []) (moisParAnnee[m.mois.slice(0, 4)] ||= new Set()).add(m.mois)
    for (const [annee, set] of Object.entries(moisParAnnee)) {
      if (set.size < 12) continue
      rows.push({ ...base, type: 'sync_complete', dedup_key: `bilan_complet:${annee}`,
        title: `Bilan ${annee} complet`,
        body: `Les 12 mois de ventes ${annee} sont importés : le bilan annuel est prêt (Ventes grossistes → Bilan).`,
        data: { bilan_annee: Number(annee) } })
    }

    // Un seul envoi ; une alerte déjà existante (lue, non lue ou écartée) est laissée telle quelle
    if (rows.length > 0) {
      await supabase.from('notifications')
        .upsert(rows, { onConflict: 'agence_id,dedup_key', ignoreDuplicates: true })
    }

    setGenerating(false)
    fetchNotifications()
  }

  const markAsRead = async (id) => {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id)
    fetchNotifications()
  }

  const markAllAsRead = async () => {
    await supabase.from('notifications')
      .update({ is_read: true })
      .eq('agence_id', profile.agence_id)
      .eq('is_read', false)
    fetchNotifications()
  }

  // « Supprimer » = écarter : l'alerte disparaît et ne sera pas recréée par la prochaine analyse
  const dismiss = async (id) => {
    await supabase.from('notifications').update({ dismissed: true, is_read: true }).eq('id', id)
    fetchNotifications()
  }

  const unread = notifications.filter(n => !n.is_read).length

  if (loading) return (
    <div className="min-h-screen bg-[#F4F7F9] flex items-center justify-center">
      <p className="text-[#087F5B] font-medium">Chargement...</p>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#F4F7F9]">
      <div className="bg-[#172B4D] px-4 sm:px-6 py-3" style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}>
        <div className="max-w-[900px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button onClick={onBack} aria-label="Retour" className="w-10 h-10 rounded-xl text-white hover:bg-white/10 flex items-center justify-center text-xl">
              <i className="ti ti-arrow-left"></i>
            </button>
            <div className="min-w-0">
              <h1 className="text-white font-bold text-base leading-tight">Alertes</h1>
              <p className="text-[#9AA9C2] text-[11px] font-bold uppercase tracking-wide">
                {unread} non lue{unread > 1 ? 's' : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unread > 0 && (
              <button onClick={markAllAsRead}
                className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold flex items-center gap-1.5">
                <i className="ti ti-checks text-lg"></i><span className="hidden sm:inline">Tout lire</span>
              </button>
            )}
            <button onClick={generateNotifications} disabled={generating}
              className="h-10 px-3 rounded-xl bg-[#087F5B] text-white text-sm font-semibold flex items-center gap-1.5 disabled:opacity-70">
              <i className={`ti ti-refresh text-lg ${generating ? 'animate-spin' : ''}`}></i>
              <span>{generating ? 'Analyse…' : 'Analyser'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-[900px] mx-auto p-4 sm:p-6 flex flex-col gap-3 pb-10">
        {notifications.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center border border-[#E1E7EC]">
            <span className="w-12 h-12 mx-auto rounded-2xl bg-[#F0FDF4] text-[#15803D] flex items-center justify-center text-2xl mb-3">
              <i className="ti ti-bell-check"></i>
            </span>
            <p className="text-[#172B4D] text-sm font-semibold">
              {generating ? 'Analyse en cours…' : 'Aucune alerte — tout est en ordre'}
            </p>
            <p className="text-[#5B6B85] text-xs mt-1">
              MedTrack vérifie à chaque ouverture : visites suspectes, visites planifiées non réalisées, objectifs en retard, cibles A sans visite depuis 30 jours.
            </p>
          </div>
        ) : (
          notifications.map(n => {
            const ty = TYPES[n.type] || { icon: 'ti-bell', color: '#5B6B85', bg: '#F0F2F5' }
            return (
              <div key={n.id} className={`bg-white rounded-2xl p-4 border border-[#E1E7EC] flex items-start gap-3 ${n.is_read ? 'opacity-60' : ''}`}>
                <span className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ background: ty.bg, color: ty.color }}>
                  <i className={`ti ${ty.icon}`}></i>
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {!n.is_read && <span className="w-2 h-2 bg-[#087F5B] rounded-full flex-shrink-0" />}
                    <p className="font-bold text-[#172B4D] text-sm">{cleanTitle(n.title)}</p>
                  </div>
                  <p className="text-sm text-[#5B6B85] mt-0.5">{n.body}</p>
                  <p className="text-xs text-[#98A2B3] mt-1">
                    {new Date(n.created_at).toLocaleDateString('fr-FR')} à{' '}
                    {new Date(n.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <div className="flex gap-1.5 flex-shrink-0">
                  {!n.is_read && (
                    <button onClick={() => markAsRead(n.id)} title="Marquer comme lue" aria-label="Marquer comme lue"
                      className="w-9 h-9 rounded-xl bg-[#EAF6F1] text-[#087F5B] flex items-center justify-center text-lg">
                      <i className="ti ti-check"></i>
                    </button>
                  )}
                  <button onClick={() => dismiss(n.id)} title="Écarter cette alerte" aria-label="Écarter cette alerte"
                    className="w-9 h-9 rounded-xl bg-[#F4F7F9] text-[#5B6B85] flex items-center justify-center text-lg">
                    <i className="ti ti-x"></i>
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}