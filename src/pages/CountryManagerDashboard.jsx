import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import GestionComptes from './GestionComptes'
import VentesGrossistes from './VentesGrossistes'

export default function CountryManagerDashboard({ session, profile, agence }) {
  const [page, setPage] = useState('dashboard')
  const [managers, setManagers] = useState([])
  const [coachingReports, setCoachingReports] = useState([])
  const [objectifs, setObjectifs] = useState([])
  const [loading, setLoading] = useState(true)
  const [savingObjectif, setSavingObjectif] = useState(null)

  // ===== Vue terrain nationale (nouveau) =====
  const [fieldVisites, setFieldVisites] = useState([])
  const [fieldPortfolios, setFieldPortfolios] = useState([])
  const [fieldObjectifs, setFieldObjectifs] = useState([])
  const [loadingField, setLoadingField] = useState(false)

  // ===== Flux de coaching =====
  const [coachingManager, setCoachingManager] = useState(null) // le manager en cours de coaching
  const [coachStep, setCoachStep] = useState('delegate') // 'delegate' | 'visit' | 'score'
  const [teamDelegates, setTeamDelegates] = useState([])
  const [loadingTeam, setLoadingTeam] = useState(false)
  const [selectedDelegate, setSelectedDelegate] = useState(null)
  const [delegateVisits, setDelegateVisits] = useState([])
  const [coachedVisitIds, setCoachedVisitIds] = useState([]) // visites déjà évaluées pour ce manager par moi
  const [loadingVisits, setLoadingVisits] = useState(false)
  const [selectedVisit, setSelectedVisit] = useState(null)
  const [scoreForm, setScoreForm] = useState({})
  const [savingCoaching, setSavingCoaching] = useState(false)

  const currentMonth = new Date().toISOString().slice(0, 7)
  const countryManagerId = profile.managers?.id

  const CRITERES = [
    { key: 'preparation_score', label: 'Préparation', icon: 'ti-clipboard-list' },
    { key: 'product_knowledge_score', label: 'Connaissance produit', icon: 'ti-pill' },
    { key: 'presentation_score', label: 'Présentation', icon: 'ti-target' },
    { key: 'argumentation_score', label: 'Argumentation', icon: 'ti-message-circle' },
    { key: 'listening_score', label: 'Écoute', icon: 'ti-ear' },
    { key: 'objection_handling_score', label: 'Gestion objections', icon: 'ti-shield' },
    { key: 'conclusion_score', label: 'Conclusion', icon: 'ti-flag-check' },
  ]
  const SCORE_LABELS = { 1: 'Insuffisant', 2: 'À améliorer', 3: 'Satisfaisant', 4: 'Bien', 5: 'Excellent' }
  const SCORE_COLORS = { 1: '#DC2626', 2: '#F59E0B', 3: '#F59E0B', 4: '#087F5B', 5: '#16A34A' }
  const RUBRIC = {
    preparation_score: { 1: 'N\'a pas préparé sa visite d\'accompagnement.', 2: 'Préparation minimale, sans objectif clair pour l\'équipe.', 3: 'Préparation correcte mais générique.', 4: 'Préparation solide, objectifs clairs pour le délégué accompagné.', 5: 'Préparation exemplaire, anticipe les besoins du délégué et du terrain.' },
    product_knowledge_score: { 1: 'Ne maîtrise pas les produits de son équipe.', 2: 'Connaissances de base incomplètes.', 3: 'Connaissances suffisantes pour encadrer.', 4: 'Bonne maîtrise, peut corriger le délégué si besoin.', 5: 'Maîtrise experte, référence pour toute l\'équipe.' },
    presentation_score: { 1: 'N\'intervient pas, reste passif pendant la visite.', 2: 'Intervention désorganisée.', 3: 'Sait intervenir correctement si besoin.', 4: 'Structure son intervention pour appuyer le délégué.', 5: 'Intervention fluide, renforce la crédibilité du délégué sans l\'écraser.' },
    argumentation_score: { 1: 'N\'aide pas le délégué face aux objections.', 2: 'Aide de façon désorganisée.', 3: 'Aide correctement sur les objections courantes.', 4: 'Structure l\'argumentation de son délégué en temps réel.', 5: 'Coache l\'argumentation avec des exemples précis et transférables.' },
    listening_score: { 1: 'N\'observe pas réellement le délégué en action.', 2: 'Observation superficielle.', 3: 'Observe correctement le déroulé de la visite.', 4: 'Observation active, identifie les points forts et faibles.', 5: 'Observation experte, détecte des axes de progrès non évidents.' },
    objection_handling_score: { 1: 'Ne sait pas débriefer une objection mal gérée.', 2: 'Débrief vague après la visite.', 3: 'Débrief correct sur la gestion des objections.', 4: 'Débrief structuré avec conseils concrets.', 5: 'Débrief qui transforme durablement la pratique du délégué.' },
    conclusion_score: { 1: 'Quitte sans faire de retour au délégué.', 2: 'Retour vague, sans plan d\'action.', 3: 'Retour correct, sans suivi précis.', 4: 'Retour clair avec un plan d\'action pour le délégué.', 5: 'Retour qui engage un vrai plan de progression suivi dans le temps.' },
  }

  useEffect(() => { fetchAll() }, [])

  const fetchAll = async () => {
    if (!countryManagerId) { setLoading(false); return }
    const monthStart = `${currentMonth}-01`

    const [{ data: m, error: errM }, { data: cr, error: errCr }, { data: obj, error: errObj }] = await Promise.all([
      supabase.from('managers').select('*').eq('country_manager_id', countryManagerId).order('nom'),
      supabase.from('coaching_reports').select('*').not('manager_id', 'is', null).gte('created_at', monthStart),
      supabase.from('objectifs').select('*').not('manager_id', 'is', null).eq('mois', currentMonth)
    ])

    if (errM || errCr || errObj) console.error('Erreur chargement Country Manager:', { errM, errCr, errObj })

    setManagers(m || [])
    setCoachingReports(cr || [])
    setObjectifs(obj || [])

    // ===== Vue terrain nationale — agrégée sur tous les délégués de tous
    // les managers de ce Country Manager, même logique que Dashboard.jsx
    // (le dashboard Manager), juste un niveau plus haut.
    if (m && m.length > 0) {
      setLoadingField(true)
      const managerIds = m.map(x => x.id)

      const { data: teamDelegatesData, error: errTeam } = await supabase
        .from('delegates').select('id')
        .in('real_manager_id', managerIds)
        .eq('agence_id', profile.agence_id)

      const delegateIds = (teamDelegatesData || []).map(d => d.id)

      if (delegateIds.length > 0) {
        const [{ data: v, error: errV }, { data: po, error: errPo }, { data: dobj, error: errDobj }] = await Promise.all([
          supabase.from('visites').select('delegate_id, statut, created_at, healthcare_professional_id')
            .in('delegate_id', delegateIds).gte('created_at', monthStart),
          supabase.from('delegate_portfolios').select('delegate_id').eq('is_active', true).in('delegate_id', delegateIds),
          supabase.from('objectifs').select('*').eq('mois', currentMonth).in('delegate_id', delegateIds)
        ])
        if (errTeam || errV || errPo || errDobj) console.error('Erreur vue terrain nationale:', { errTeam, errV, errPo, errDobj })
        setFieldVisites(v || [])
        setFieldPortfolios(po || [])
        setFieldObjectifs(dobj || [])
      } else {
        setFieldVisites([]); setFieldPortfolios([]); setFieldObjectifs([])
      }
      setLoadingField(false)
    }

    setLoading(false)
  }

  const getCoachingCount = (managerId) => coachingReports.filter(c => c.manager_id === managerId).length
  const getObjectif = (managerId) => objectifs.find(o => o.manager_id === managerId)

  const handleSetObjectif = async (managerId, value) => {
    setSavingObjectif(managerId)
    const existing = getObjectif(managerId)
    let error
    if (existing) {
      const r = await supabase.from('objectifs').update({ objectif_visites: value }).eq('id', existing.id)
      error = r.error
    } else {
      const r = await supabase.from('objectifs').insert({
        agence_id: profile.agence_id, manager_id: managerId, mois: currentMonth, objectif_visites: value
      })
      error = r.error
    }
    setSavingObjectif(null)
    if (error) { alert('Erreur : ' + error.message); return }
    fetchAll()
  }

  // ===== Ouverture du flux de coaching =====
  const startCoaching = async (manager) => {
    setCoachingManager(manager)
    setCoachStep('delegate')
    setSelectedDelegate(null)
    setSelectedVisit(null)
    setScoreForm({})
    setLoadingTeam(true)
    const { data, error } = await supabase.from('delegates')
      .select('id, nom, prenom')
      .eq('real_manager_id', manager.id)
      .eq('agence_id', profile.agence_id)
      .order('nom')
    setLoadingTeam(false)
    if (error) { alert('Erreur : ' + error.message); setCoachingManager(null); return }
    setTeamDelegates(data || [])
  }

  const pickDelegate = async (delegate) => {
    setSelectedDelegate(delegate)
    setLoadingVisits(true)
    const { data, error } = await supabase.from('visites')
      .select('id, nom_contact, created_at, produit, statut')
      .eq('delegate_id', delegate.id)
      .order('created_at', { ascending: false })
      .limit(20)
    setLoadingVisits(false)
    if (error) { alert('Erreur : ' + error.message); return }
    setDelegateVisits(data || [])
    const ids = (data || []).map(v => v.id)
    if (ids.length > 0) {
      const { data: done } = await supabase.from('coaching_reports')
        .select('visit_id')
        .eq('manager_id', coachingManager.id)
        .eq('evaluator_id', profile.id)
        .in('visit_id', ids)
      setCoachedVisitIds((done || []).map(d => d.visit_id))
    } else {
      setCoachedVisitIds([])
    }
    setCoachStep('visit')
  }

  const pickVisit = (visit) => {
    setSelectedVisit(visit)
    setCoachStep('score')
  }

  const handleSaveCoaching = async () => {
    const missing = CRITERES.filter(c => !scoreForm[c.key])
    if (missing.length > 0) { alert('Merci de noter tous les critères'); return }
    setSavingCoaching(true)

    const scores = CRITERES.map(c => scoreForm[c.key])
    const globalScore = (scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(1)

    const { error } = await supabase.from('coaching_reports').insert({
      visit_id: selectedVisit.id,
      manager_id: coachingManager.id,
      evaluator_id: profile.id,
      preparation_score: scoreForm.preparation_score,
      product_knowledge_score: scoreForm.product_knowledge_score,
      presentation_score: scoreForm.presentation_score,
      argumentation_score: scoreForm.argumentation_score,
      listening_score: scoreForm.listening_score,
      objection_handling_score: scoreForm.objection_handling_score,
      conclusion_score: scoreForm.conclusion_score,
      global_score: globalScore,
      strengths: scoreForm.strengths || null,
      improvements: scoreForm.improvements || null,
      recommendations: scoreForm.recommendations || null,
    })

    setSavingCoaching(false)
    if (error) {
      alert(error.code === '23505'
        ? 'Vous avez déjà évalué ce manager sur cette visite. Choisissez une autre visite.'
        : 'Erreur : ' + error.message)
      return
    }

    setCoachingManager(null)
    fetchAll()
  }

  const managersSansCoaching = managers.filter(m => getCoachingCount(m.id) === 0)

  // KPI terrain nationaux — même logique que le dashboard Manager, agrégée
  // sur tous les délégués de tous les managers de ce Country Manager.
  const totalVisitesRealisees = fieldVisites.filter(v => v.statut === 'Réalisée').length
  const totalCiblesNational = fieldPortfolios.length
  const ciblesVisiteesNational = new Set(fieldVisites.filter(v => v.healthcare_professional_id).map(v => v.healthcare_professional_id)).size
  const couvertureNationale = totalCiblesNational > 0 ? Math.round((ciblesVisiteesNational / totalCiblesNational) * 100) : 0
  const objTotalNational = fieldObjectifs.reduce((s, o) => s + (o.objectif_visites || 0), 0)
  const objRealiseNational = fieldObjectifs.reduce((s, o) => {
    const dvs = fieldVisites.filter(v => v.delegate_id === o.delegate_id && v.statut === 'Réalisée')
    return s + dvs.length
  }, 0)
  const objPctNational = objTotalNational > 0 ? Math.round((objRealiseNational / objTotalNational) * 100) : null


  const nbCoaches = managers.length - managersSansCoaching.length
  const pctCoaches = managers.length > 0 ? Math.round((nbCoaches / managers.length) * 100) : null
  const niveau = (pct) => pct >= 80 ? '#15803D' : pct >= 50 ? '#F59E0B' : '#DC2626'
  const prenom = profile.managers?.prenom || ''
  const salut = new Date().getHours() < 18 ? 'Bonjour' : 'Bonsoir'
  const dateDuJour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  const initiales = (p) => `${p?.prenom?.[0] || ''}${p?.nom?.[0] || ''}`.toUpperCase()

  // Petites briques visuelles, identiques au tableau de bord Manager
  const Titre = ({ children }) => (
    <p className="text-xs font-bold text-[#5B6B85] uppercase tracking-wider mb-3">{children}</p>
  )
  const Progress = ({ pct, color }) => (
    <div className="bg-[#F0F2F5] rounded-full h-1.5 mt-2.5 overflow-hidden">
      <div className="h-1.5 rounded-full transition-all" style={{ width: `${Math.min(pct, 100)}%`, background: color }} />
    </div>
  )
  const Kpi = ({ label, value, sub, icon, tone, pct }) => (
    <div className="bg-white rounded-2xl border border-[#E1E7EC] p-4 flex flex-col">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-[#5B6B85] font-semibold">{label}</p>
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-[17px] flex-shrink-0 ${tone}`}>
          <i className={`ti ${icon}`}></i>
        </span>
      </div>
      <p className="text-[28px] font-extrabold text-[#172B4D] leading-tight mt-1.5">{value}</p>
      {pct !== null && pct !== undefined && <Progress pct={pct} color={niveau(pct)} />}
      {sub && <p className="text-xs text-[#5B6B85] mt-auto pt-2">{sub}</p>}
    </div>
  )

  if (loading) return (
    <div className="min-h-screen bg-[#F4F7F9] flex items-center justify-center">
      <p className="text-[#087F5B] font-medium">Chargement...</p>
    </div>
  )

  if (!countryManagerId) {
    return (
      <div className="min-h-screen bg-[#F4F7F9] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl p-6 max-w-sm text-center border border-[#E1E7EC]">
          <span className="w-12 h-12 mx-auto rounded-2xl bg-[#FEF3E2] text-[#B45309] flex items-center justify-center text-2xl mb-3">
            <i className="ti ti-id-badge"></i>
          </span>
          <p className="text-[#172B4D] font-semibold mb-2">Fiche d'identité manquante</p>
          <p className="text-sm text-[#5B6B85] mb-4">
            Votre compte Country Manager n'est pas encore relié à une fiche d'identité. Demandez à un administrateur de la compléter depuis "Comptes".
          </p>
          <button onClick={() => supabase.auth.signOut()}
            className="bg-[#EEF1F4] text-[#5B6B85] font-semibold px-4 py-2 rounded-xl text-sm">
            Se déconnecter
          </button>
        </div>
      </div>
    )
  }

  if (page === 'comptes') return <GestionComptes onBack={() => setPage('dashboard')} profile={profile} />
  if (page === 'ventes') return <VentesGrossistes onBack={() => setPage('dashboard')} profile={profile} />

  const ETAPES = [
    { id: 'delegate', label: 'Délégué' },
    { id: 'visit', label: 'Visite' },
    { id: 'score', label: 'Évaluation' },
  ]
  const etapeIndex = ETAPES.findIndex(e => e.id === coachStep)

  return (
    <div className="min-h-screen bg-[#F4F7F9]">
      {/* En-tête */}
      <div className="bg-[#172B4D] px-4 sm:px-6 py-3" style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}>
        <div className="max-w-[1180px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#5FD9AE]/15 flex items-center justify-center flex-shrink-0">
              <i className="ti ti-medical-cross text-[21px] text-[#5FD9AE]"></i>
            </span>
            <div className="min-w-0">
              <p className="text-white font-extrabold text-base leading-tight">MedTrack</p>
              <p className="text-[#9AA9C2] text-[11px] font-bold uppercase tracking-wide truncate">
                {agence?.nom || 'Mon agence'} · Country Manager
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <button onClick={fetchAll} title="Actualiser" aria-label="Actualiser"
              className="w-10 h-10 rounded-xl text-[#D7DEEA] hover:bg-white/10 flex items-center justify-center text-xl">
              <i className={`ti ti-refresh ${loadingField ? 'animate-spin' : ''}`}></i>
            </button>
            <button onClick={() => setPage('ventes')}
              className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold flex items-center gap-2">
              <i className="ti ti-building-store text-lg"></i><span className="hidden sm:inline">Ventes</span>
            </button>
            <button onClick={() => setPage('comptes')}
              className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold flex items-center gap-2">
              <i className="ti ti-users text-lg"></i><span className="hidden sm:inline">Comptes</span>
            </button>
            <button onClick={() => supabase.auth.signOut()} title="Se déconnecter" aria-label="Se déconnecter"
              className="w-10 h-10 rounded-xl text-[#8FA0BC] hover:bg-white/10 flex items-center justify-center text-xl">
              <i className="ti ti-logout"></i>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-5 flex flex-col gap-7 pb-12">
        <div>
          <h1 className="text-xl sm:text-[22px] font-extrabold text-[#172B4D]">{salut}{prenom ? ` ${prenom}` : ''}</h1>
          <p className="text-sm text-[#5B6B85] capitalize">{dateDuJour}</p>
        </div>

        {/* Vue nationale */}
        <div>
          <Titre>Activité terrain — vue nationale {loadingField && '· mise à jour…'}</Titre>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi label="Visites ce mois" value={totalVisitesRealisees} icon="ti-map-pin-check" tone="bg-[#EAF6F1] text-[#087F5B]"
              sub="Réalisées par toutes les équipes" />
            <Kpi label="Couverture" value={`${couvertureNationale}%`} icon="ti-target-arrow" tone="bg-[#EDF3FE] text-[#2563EB]"
              pct={totalCiblesNational > 0 ? couvertureNationale : null}
              sub={`${ciblesVisiteesNational}/${totalCiblesNational} cibles visitées`} />
            <Kpi label="Objectifs" value={objPctNational !== null ? `${objPctNational}%` : '—'} icon="ti-flag-2" tone="bg-[#FEF6E7] text-[#B45309]"
              pct={objPctNational}
              sub={objPctNational !== null ? `${objRealiseNational}/${objTotalNational} visites` : 'Non définis par les managers'} />
            <Kpi label="Managers coachés" value={managers.length > 0 ? `${nbCoaches}/${managers.length}` : '0'} icon="ti-school" tone="bg-[#F3EEFF] text-[#7C3AED]"
              pct={pctCoaches}
              sub={`${coachingReports.length} coaching${coachingReports.length > 1 ? 's' : ''} ce mois`} />
          </div>
        </div>

        {/* Alerte coaching */}
        {managersSansCoaching.length > 0 ? (
          <div className="bg-white rounded-2xl border border-[#E1E7EC] border-l-4 border-l-[#DC2626] p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <p className="text-[15px] font-bold text-[#172B4D]">Pas encore coachés ce mois</p>
              <span className="text-xs font-extrabold text-[#DC2626] bg-[#FDEDED] px-2.5 py-1 rounded-full">{managersSansCoaching.length}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {managersSansCoaching.map(m => (
                <button key={m.id} onClick={() => startCoaching(m)}
                  className="inline-flex items-center gap-1.5 bg-[#F0F2F5] hover:bg-[#E7ECF1] rounded-full pl-1 pr-3 py-1 text-sm text-[#172B4D] font-medium">
                  <span className="w-6 h-6 rounded-full bg-white text-[#5B6B85] text-[10px] font-extrabold flex items-center justify-center">{initiales(m)}</span>
                  {m.prenom} {m.nom}
                </button>
              ))}
            </div>
          </div>
        ) : managers.length > 0 ? (
          <div className="bg-[#F0FDF4] border border-[#15803D]/20 rounded-2xl p-4 flex items-center gap-3">
            <i className="ti ti-circle-check text-2xl text-[#15803D]"></i>
            <p className="text-sm font-bold text-[#166534]">Tous les managers ont été coachés ce mois</p>
          </div>
        ) : null}

        {/* Managers */}
        <div>
          <Titre>Mes managers ({managers.length})</Titre>
          {managers.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 text-center border border-[#E1E7EC]">
              <span className="w-12 h-12 mx-auto rounded-2xl bg-[#F0F2F5] text-[#5B6B85] flex items-center justify-center text-2xl mb-3">
                <i className="ti ti-user-plus"></i>
              </span>
              <p className="text-[#172B4D] text-sm font-semibold">Aucun manager rattaché pour l'instant</p>
              <p className="text-[#5B6B85] text-xs mt-1 mb-4">Créez-le depuis « Comptes » : il sera automatiquement rattaché à vous.</p>
              <button onClick={() => setPage('comptes')} className="bg-[#087F5B] text-white text-sm font-semibold px-4 py-2.5 rounded-xl">
                Créer un manager
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {managers.map(m => {
                const nbCoaching = getCoachingCount(m.id)
                const objectif = getObjectif(m.id)
                const objectifValue = objectif?.objectif_visites ?? 3
                const progress = objectifValue > 0 ? Math.min(100, Math.round((nbCoaching / objectifValue) * 100)) : 0
                const atteint = nbCoaching >= objectifValue
                const enCours = savingObjectif === m.id

                return (
                  <div key={m.id} className="bg-white rounded-2xl p-4 border border-[#E1E7EC] flex flex-col">
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-full bg-[#EDF3FE] text-[#2563EB] text-sm font-extrabold flex items-center justify-center flex-shrink-0">
                        {initiales(m)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-[#172B4D] text-sm truncate">{m.prenom} {m.nom}</p>
                        {m.telephone && (
                          <a href={`tel:${m.telephone}`} className="text-xs text-[#5B6B85] flex items-center gap-1">
                            <i className="ti ti-phone"></i>{m.telephone}
                          </a>
                        )}
                      </div>
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full flex-shrink-0 ${atteint ? 'bg-[#E7F5EF] text-[#087F5B]' : 'bg-[#FEF3E2] text-[#B45309]'}`}>
                        {nbCoaching}/{objectifValue}
                      </span>
                    </div>

                    <div className="bg-[#F0F2F5] rounded-full h-1.5 mt-4 overflow-hidden">
                      <div className="h-1.5 rounded-full transition-all" style={{ width: `${progress}%`, background: atteint ? '#087F5B' : '#F59E0B' }} />
                    </div>
                    <p className="text-xs text-[#5B6B85] mt-1.5">Visites en duo réalisées ce mois</p>

                    {/* Objectif mensuel : boutons − / + (enregistré immédiatement) */}
                    <div className="flex items-center justify-between mt-3 bg-[#F4F7F9] rounded-xl px-3 py-2">
                      <span className="text-xs font-semibold text-[#5B6B85]">Objectif / mois</span>
                      <div className="flex items-center gap-2">
                        <button onClick={() => handleSetObjectif(m.id, Math.max(0, objectifValue - 1))} disabled={enCours || objectifValue <= 0}
                          aria-label="Diminuer l'objectif"
                          className="w-7 h-7 rounded-lg bg-white border border-[#E1E7EC] text-[#172B4D] flex items-center justify-center disabled:opacity-40">
                          <i className="ti ti-minus text-sm"></i>
                        </button>
                        <span className="w-6 text-center text-sm font-bold text-[#172B4D]">{enCours ? '…' : objectifValue}</span>
                        <button onClick={() => handleSetObjectif(m.id, Math.min(20, objectifValue + 1))} disabled={enCours || objectifValue >= 20}
                          aria-label="Augmenter l'objectif"
                          className="w-7 h-7 rounded-lg bg-white border border-[#E1E7EC] text-[#172B4D] flex items-center justify-center disabled:opacity-40">
                          <i className="ti ti-plus text-sm"></i>
                        </button>
                      </div>
                    </div>

                    <button onClick={() => startCoaching(m)}
                      className="mt-3 w-full bg-[#172B4D] hover:bg-[#21385F] text-white text-sm font-semibold py-2.5 rounded-xl flex items-center justify-center gap-2">
                      <i className="ti ti-clipboard-check text-base"></i> Coacher ce manager
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* ===== Fenêtre de coaching, en 3 étapes (plein bas d'écran sur téléphone) ===== */}
      {coachingManager && (
        <div className="fixed inset-0 bg-[#172B4D]/60 flex items-end sm:items-center justify-center z-50 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl w-full sm:max-w-lg shadow-2xl max-h-[92vh] flex flex-col">

            <div className="px-5 pt-5 pb-4 border-b border-[#F0F2F5]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-full bg-[#EDF3FE] text-[#2563EB] text-sm font-extrabold flex items-center justify-center flex-shrink-0">
                    {initiales(coachingManager)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs text-[#5B6B85] font-semibold uppercase tracking-wide">Coaching</p>
                    <p className="font-bold text-[#172B4D] truncate">{coachingManager.prenom} {coachingManager.nom}</p>
                  </div>
                </div>
                <button onClick={() => setCoachingManager(null)} aria-label="Fermer"
                  className="w-9 h-9 rounded-xl bg-[#F4F7F9] text-[#5B6B85] flex items-center justify-center text-lg">
                  <i className="ti ti-x"></i>
                </button>
              </div>
              {/* Indicateur d'étapes */}
              <div className="flex items-center gap-2 mt-4">
                {ETAPES.map((e, i) => (
                  <div key={e.id} className="flex-1">
                    <div className={`h-1.5 rounded-full ${i <= etapeIndex ? 'bg-[#087F5B]' : 'bg-[#E1E7EC]'}`} />
                    <p className={`text-[11px] mt-1 font-semibold ${i === etapeIndex ? 'text-[#087F5B]' : 'text-[#5B6B85]'}`}>{i + 1}. {e.label}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-4 overflow-y-auto">
              {/* Étape 1 — choisir le délégué accompagné */}
              {coachStep === 'delegate' && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-semibold text-[#172B4D] mb-1">Quel délégué de son équipe accompagniez-vous ?</p>
                  {loadingTeam ? (
                    <p className="text-sm text-[#5B6B85] text-center py-4">Chargement...</p>
                  ) : teamDelegates.length === 0 ? (
                    <div className="bg-[#FEF3E2] border border-[#F59E0B]/30 rounded-xl p-3 flex gap-2">
                      <i className="ti ti-alert-triangle text-[#B45309]"></i>
                      <p className="text-xs text-[#92400E] font-semibold">
                        Aucun délégué n'est encore rattaché à ce manager (champ "Manager responsable" dans Comptes).
                      </p>
                    </div>
                  ) : (
                    teamDelegates.map(d => (
                      <button key={d.id} onClick={() => pickDelegate(d)}
                        className="text-left p-3 rounded-xl border border-[#E1E7EC] hover:border-[#087F5B] flex items-center gap-3">
                        <span className="w-8 h-8 rounded-full bg-[#EAF6F1] text-[#087F5B] text-xs font-extrabold flex items-center justify-center">{initiales(d)}</span>
                        <span className="flex-1 text-sm text-[#172B4D] font-semibold">{d.prenom} {d.nom}</span>
                        <i className="ti ti-chevron-right text-[#98A2B3]"></i>
                      </button>
                    ))
                  )}
                </div>
              )}

              {/* Étape 2 — choisir la visite */}
              {coachStep === 'visit' && (
                <div className="flex flex-col gap-2">
                  <button onClick={() => setCoachStep('delegate')} className="text-xs text-[#2563EB] font-semibold mb-1 text-left flex items-center gap-1">
                    <i className="ti ti-arrow-left"></i> Changer de délégué
                  </button>
                  <p className="text-sm font-semibold text-[#172B4D] mb-1">Quelle visite de {selectedDelegate.prenom} concerne ce coaching ?</p>
                  {loadingVisits ? (
                    <p className="text-sm text-[#5B6B85] text-center py-4">Chargement...</p>
                  ) : delegateVisits.length === 0 ? (
                    <p className="text-xs text-[#5B6B85] text-center py-4">Aucune visite récente pour ce délégué.</p>
                  ) : (
                    delegateVisits.map(v => {
                      const dejaFait = coachedVisitIds.includes(v.id)
                      return (
                        <button key={v.id} onClick={() => !dejaFait && pickVisit(v)} disabled={dejaFait}
                          className={`text-left p-3 rounded-xl border border-[#E1E7EC] ${dejaFait ? 'bg-[#F4F7F9] opacity-70' : 'hover:border-[#087F5B]'}`}>
                          <p className="text-sm font-semibold text-[#172B4D]">{v.nom_contact || 'Sans nom'}</p>
                          <p className="text-xs text-[#5B6B85]">
                            {new Date(v.created_at).toLocaleDateString('fr-FR')} {v.produit && `· ${v.produit}`}
                          </p>
                          {dejaFait && (
                            <p className="text-xs text-[#087F5B] font-semibold mt-1 flex items-center gap-1">
                              <i className="ti ti-circle-check"></i> Déjà évaluée par vous
                            </p>
                          )}
                        </button>
                      )
                    })
                  )}
                </div>
              )}

              {/* Étape 3 — notation */}
              {coachStep === 'score' && (
                <div className="flex flex-col gap-5">
                  <button onClick={() => setCoachStep('visit')} className="text-xs text-[#2563EB] font-semibold text-left flex items-center gap-1">
                    <i className="ti ti-arrow-left"></i> Changer de visite
                  </button>
                  <div className="bg-[#F4F7F9] rounded-xl p-3 text-xs text-[#5B6B85]">
                    Visite de <span className="font-semibold text-[#172B4D]">{selectedDelegate.prenom} {selectedDelegate.nom}</span> — {selectedVisit.nom_contact}
                  </div>

                  {CRITERES.map(c => (
                    <div key={c.key}>
                      <p className="text-sm font-semibold text-[#172B4D] mb-2 flex items-center gap-2">
                        <i className={`ti ${c.icon} text-base text-[#5B6B85]`}></i>{c.label}
                      </p>
                      <div className="flex gap-1.5">
                        {[1, 2, 3, 4, 5].map(s => (
                          <button key={s} onClick={() => setScoreForm(f => ({ ...f, [c.key]: s }))}
                            className="flex-1 py-2.5 rounded-xl text-sm font-bold transition-colors"
                            style={{
                              background: scoreForm[c.key] >= s ? SCORE_COLORS[scoreForm[c.key]] : '#EEF1F4',
                              color: scoreForm[c.key] >= s ? '#fff' : '#5B6B85'
                            }}>
                            {s}
                          </button>
                        ))}
                      </div>
                      {scoreForm[c.key] && (
                        <div className="bg-[#F4F7F9] rounded-xl p-2.5 mt-2">
                          <p className="text-xs font-bold mb-0.5" style={{ color: SCORE_COLORS[scoreForm[c.key]] }}>{SCORE_LABELS[scoreForm[c.key]]}</p>
                          <p className="text-xs text-[#172B4D] leading-snug">{RUBRIC[c.key]?.[scoreForm[c.key]]}</p>
                        </div>
                      )}
                    </div>
                  ))}

                  {[
                    { k: 'strengths', l: 'Points forts' },
                    { k: 'improvements', l: "Axes d'amélioration" },
                    { k: 'recommendations', l: 'Recommandations' },
                  ].map(f => (
                    <div key={f.k}>
                      <label className="text-xs font-semibold text-[#5B6B85] uppercase tracking-wide">{f.l}</label>
                      <textarea value={scoreForm[f.k] || ''} onChange={e => setScoreForm(s => ({ ...s, [f.k]: e.target.value }))}
                        className="w-full mt-1 p-3 rounded-xl border border-[#E1E7EC] bg-white text-sm text-[#172B4D] h-20 resize-none focus:outline-none focus:border-[#087F5B]" />
                    </div>
                  ))}

                  <button onClick={handleSaveCoaching} disabled={savingCoaching}
                    className="w-full bg-[#087F5B] text-white font-semibold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                    <i className={`ti ${savingCoaching ? 'ti-loader-2 animate-spin' : 'ti-device-floppy'} text-lg`}></i>
                    {savingCoaching ? 'Enregistrement...' : 'Enregistrer le coaching'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}