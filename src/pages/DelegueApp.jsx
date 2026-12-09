import { useState, useEffect, useRef } from 'react'
import { supabase } from '../supabase'
import { safeFileName, getFileUrl } from '../storageFile'
import {
  saveVisiteLocally, getPendingVisites, deleteLocalVisite,
  countPendingVisites, isOnline,
  saveAgendaOffline, getAgendaOffline,
  savePortfolioOffline, getPortfolioOffline,
  saveProduitsOffline, getProduitsOffline,
  saveSupportsOffline, getSupportsOffline,
  getOfflineStats, setLastSync
} from '../offline'
import Extranet from './Extranet'
import VisiteDetail from './VisiteDetail'
import ProfilDelegue from './ProfilDelegue'
import MesVentes, { CarteVentes } from './MesVentes'

// Les icônes (classes "ti ti-...") viennent du paquet @tabler/icons-webfont,
// importé une fois pour toute l'application dans src/main.jsx.
const NAV_HEIGHT = 64

export default function DelegueApp({ session, profile }) {
  const [visites, setVisites] = useState([])
  const [produits, setProduits] = useState([])
  const [portfolio, setPortfolio] = useState([])
  const [agenda, setAgenda] = useState([])
  const [supports, setSupports] = useState([])
  const [objectifMois, setObjectifMois] = useState(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState('accueil')
  const [position, setPosition] = useState(null)
  const [pendingCount, setPendingCount] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const [offlineStats, setOfflineStats] = useState(null)
  const [selectedVisite, setSelectedVisite] = useState(null)
  const [showProfil, setShowProfil] = useState(false)
  const [extranetAccess, setExtranetAccess] = useState(true) // défaut true tant que non chargé, pour ne pas masquer par erreur
  const watchRef = useRef(null)
  const photoRef = useRef(null)
  const photoFileRef = useRef(null)

  const [form, setForm] = useState({
    medecin_id: '', produits_ids: [], type_lieu: '',
    nom_contact: '', titre_contact: '', telephone_contact: '',
    statut: 'Réalisée', note: '', type: 'immediate',
    date_prevue: '', photoPreview: null,
    visit_plan_id: '', healthcare_professional_id: '',
    establishment_id: '', campaign_id: '', plan_visit_type: ''
  })
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState(false)
  // Heure à laquelle le délégué a réellement ouvert la visite (sert au calcul de la durée)
  const [visitStartedAt, setVisitStartedAt] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdate, setLastUpdate] = useState(null)
  const [loadError, setLoadError] = useState('')

  const fetchData = async () => {
    setRefreshing(true)
    if (isOnline()) {
      const moisCourant = new Date().toISOString().slice(0, 7)
      const [{ data: v, error: errV }, { data: p }, { data: po, error: errPo }, { data: ag, error: errAg }, { data: sup }, { data: delegateRow }, { data: obj }] = await Promise.all([
        supabase.from('visites')
          .select('*')
          .eq('delegate_id', profile.delegate_id)
          .order('created_at', { ascending: false }),
        supabase.from('produits')
          .select('*')
          .eq('agence_id', profile.agence_id)
          .eq('statut_produit', 'Normal')
          .order('nom'),
        supabase.from('delegate_portfolios')
          .select('*, commercial_targets(priority, healthcare_professionals(id, nom, prenom, specialite, establishments(nom))), campaigns(nom)')
          .eq('delegate_id', profile.delegate_id)
          .eq('is_active', true),
        supabase.from('visit_plans')
          .select('*, healthcare_professionals(nom, prenom, potential), establishments(nom), campaigns(nom)')
          .eq('delegate_id', profile.delegate_id)
          .in('statut', ['pending', 'confirmed'])
          .order('planned_date', { ascending: true }),
        supabase.from('content_assets')
          .select('*, produits(nom), laboratoires(nom)')
          .eq('agence_id', profile.agence_id)
          .eq('is_published', true),
        supabase.from('delegates')
          .select('extranet_access')
          .eq('id', profile.delegate_id)
          .single(),
        // Objectif de visites du mois fixé par le manager (affiché en barre de progression)
        supabase.from('objectifs')
          .select('objectif_visites')
          .eq('delegate_id', profile.delegate_id)
          .eq('mois', moisCourant)
          .limit(1)
      ])

      // Si l'agenda n'a pas pu être chargé, on garde la version en cache au lieu
      // de l'écraser par une liste vide.
      let agendaData = ag || []
      if (errAg) {
        console.error('Erreur chargement agenda:', errAg)
        agendaData = await getAgendaOffline()
      }
      const firstError = errAg || errV || errPo
      if (firstError) {
        setLoadError(`Données non actualisées (${errAg ? 'agenda' : errV ? 'visites' : 'cibles'}) : ${firstError.message}`)
      } else {
        setLoadError('')
        setLastUpdate(new Date())
      }

      setVisites(v || [])
      setProduits(p || [])
      setPortfolio(po || [])
      setAgenda(agendaData)
      setSupports(sup || [])
      setExtranetAccess(delegateRow?.extranet_access !== false)
      setObjectifMois(obj?.[0]?.objectif_visites || null)

      await Promise.all([
        ...(errAg ? [] : [saveAgendaOffline(agendaData)]),
        savePortfolioOffline(po || []),
        saveProduitsOffline(p || []),
        saveSupportsOffline(sup || []),
        setLastSync('last_sync')
      ])
    } else {
      const [ag, po, p, sup] = await Promise.all([
        getAgendaOffline(),
        getPortfolioOffline(),
        getProduitsOffline(),
        getSupportsOffline()
      ])
      setAgenda(ag)
      setPortfolio(po)
      setProduits(p)
      setSupports(sup)
    }

    const stats = await getOfflineStats()
    setOfflineStats(stats)
    setLoading(false)
    setRefreshing(false)
  }

  const startTracking = () => {
    if (!navigator.geolocation) return
    watchRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        setPosition({ lat, lng })
        await supabase.from('profiles')
          .update({ last_lat: lat, last_lng: lng, last_seen: new Date().toISOString() })
          .eq('id', session.user.id)
      },
      null,
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 5000 }
    )
  }

  const checkPending = async () => {
    const count = await countPendingVisites()
    setPendingCount(count)
  }

  const syncPendingVisites = async () => {
    if (!isOnline()) { alert('Pas de connexion internet'); return }
    setSyncing(true)
    const pending = await getPendingVisites()
    let synced = 0
    for (const v of pending) {
      const { local_id, synced: _, produits_ids, ...visite } = v
      const { data, error } = await supabase.from('visites').insert(visite).select().single()
      if (!error && data) {
        if (produits_ids?.length > 0) {
          await supabase.from('visite_produits').insert(
            produits_ids.map(pid => ({ visite_id: data.id, produit_id: pid, agence_id: profile.agence_id }))
          )
        }
        // Même traitement qu'une visite enregistrée en ligne : score + planification clôturée
        await supabase.rpc('calculate_confidence_score', { visit_id: data.id })
        if (visite.visit_plan_id) {
          await supabase.from('visit_plans').update({ statut: 'done' }).eq('id', visite.visit_plan_id)
        }
        await deleteLocalVisite(local_id)
        synced++
      }
    }
    setSyncing(false)
    setPendingCount(0)
    fetchData()
    alert(`${synced} visite(s) synchronisée(s) !`)
  }

  useEffect(() => {
    fetchData()
    startTracking()
    checkPending()

    const channel = supabase
      .channel('visites-delegue')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'visites',
        filter: `delegate_id=eq.${profile.delegate_id}`
      }, () => { fetchData() })
      .subscribe()

    // Dès que le manager planifie, reprogramme ou annule une visite pour ce délégué
    const planChannel = supabase
      .channel('agenda-delegue')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'visit_plans',
        filter: `delegate_id=eq.${profile.delegate_id}`
      }, () => { fetchData() })
      .subscribe()

    // Actualisation au retour sur l'application (téléphone sorti de veille, onglet réactivé)
    const onVisible = () => { if (document.visibilityState === 'visible') fetchData() }
    document.addEventListener('visibilitychange', onVisible)

    const interval = setInterval(fetchData, 30000)
    window.addEventListener('online', syncPendingVisites)

    return () => {
      clearInterval(interval)
      supabase.removeChannel(channel)
      supabase.removeChannel(planChannel)
      document.removeEventListener('visibilitychange', onVisible)
      if (watchRef.current) navigator.geolocation.clearWatch(watchRef.current)
      window.removeEventListener('online', syncPendingVisites)
    }
  }, [])

  // Chronomètre de visite : démarre à l'ouverture d'un formulaire vierge, et se conserve
  // si le délégué change d'onglet en cours de saisie.
  useEffect(() => {
    if (page !== 'visite') return
    const formVide = !form.nom_contact && form.produits_ids.length === 0
    if (!visitStartedAt || formVide) setVisitStartedAt(new Date().toISOString())
  }, [page])

  // Chaque changement d'onglet remonte en haut de l'écran
  useEffect(() => { window.scrollTo(0, 0) }, [page])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const toggleProduit = (id) => {
    setForm(f => ({
      ...f,
      produits_ids: f.produits_ids.includes(id)
        ? f.produits_ids.filter(x => x !== id)
        : [...f.produits_ids, id]
    }))
  }

  const resetForm = () => {
    photoFileRef.current = null
    setVisitStartedAt(null)
    setForm({
      medecin_id: '', produits_ids: [], type_lieu: '',
      nom_contact: '', titre_contact: '', telephone_contact: '',
      statut: 'Réalisée', note: '', type: 'immediate',
      date_prevue: '', photoPreview: null,
      visit_plan_id: '', healthcare_professional_id: '',
      establishment_id: '', campaign_id: '', plan_visit_type: ''
    })
  }

  const handleSave = async () => {
    if (!form.type_lieu) { alert('Sélectionnez le type de lieu'); return }
    if (!form.nom_contact) { alert('Le nom du contact est obligatoire'); return }
    if (form.produits_ids.length === 0) { alert('Sélectionnez au moins un produit'); return }
    if (form.type === 'planifiee' && !form.date_prevue) { alert('Choisissez une date'); return }

    setSaving(true)
    let photo_url = null

    if (photoFileRef.current && isOnline()) {
      const file = photoFileRef.current
      // Espace privé PHOTOS, rangé par agence puis par délégué
      const fileName = `${profile.agence_id}/${profile.delegate_id}/${Date.now()}_${safeFileName(file.name)}`
      const { error: uploadError } = await supabase.storage.from('PHOTOS').upload(fileName, file)
      if (uploadError) {
        const continuer = confirm(
          'La photo n\'a pas pu être envoyée (' + uploadError.message + ').\n\n' +
          'Enregistrer quand même la visite, sans photo ?'
        )
        if (!continuer) { setSaving(false); return }
      } else {
        photo_url = fileName // chemin dans l'espace privé, plus de lien public
      }
    }

    const visiteData = {
      delegate_id: profile.delegate_id,
      medecin_id: form.medecin_id || null,
      type_lieu: form.type_lieu,
      nom_contact: form.nom_contact,
      titre_contact: form.titre_contact,
      telephone_contact: form.telephone_contact,
      produit: produits.filter(p => form.produits_ids.includes(p.id)).map(p => p.nom).join(', '),
      statut: form.type === 'planifiee' ? 'Planifiée' : form.statut,
      note: form.note,
      latitude: form.type === 'immediate' ? position?.lat || null : null,
      longitude: form.type === 'immediate' ? position?.lng || null : null,
      gps_start_lat: form.type === 'immediate' ? position?.lat || null : null,
      gps_start_lng: form.type === 'immediate' ? position?.lng || null : null,
      started_at: form.type === 'immediate' ? (visitStartedAt || new Date().toISOString()) : null,
      ended_at: form.type === 'immediate' ? new Date().toISOString() : null,
      type: form.type,
      date_prevue: form.date_prevue || null,
      agence_id: profile.agence_id,
      photo_url,
      visit_plan_id: form.visit_plan_id || null,
      healthcare_professional_id: form.healthcare_professional_id || null,
      establishment_id: form.establishment_id || null,
      campaign_id: form.campaign_id || null,
      // Une visite planifiée en duo (Accompagnée / Coaching) le reste une fois réalisée
      visit_type: ['accompanied', 'coaching'].includes(form.plan_visit_type) ? form.plan_visit_type : 'planned'
    }

    if (!isOnline()) {
      await saveVisiteLocally({ ...visiteData, produits_ids: form.produits_ids })
      await checkPending()
      setSaving(false)
      setSuccess(true)
      resetForm()
      setTimeout(() => { setPage('accueil'); setSuccess(false) }, 1500)
      return
    }

    const { data: saved } = await supabase.from('visites').insert(visiteData).select().single()

    if (saved) {
      if (form.produits_ids.length > 0) {
        await supabase.from('visite_produits').insert(
          form.produits_ids.map(pid => ({ visite_id: saved.id, produit_id: pid, agence_id: profile.agence_id }))
        )
      }
      await supabase.rpc('calculate_confidence_score', { visit_id: saved.id })
      await supabase.from('audit_logs').insert({
        agence_id: profile.agence_id,
        user_id: profile.id,
        action: 'visit_created',
        table_name: 'visites',
        record_id: saved.id,
        new_values: { delegate_id: saved.delegate_id, statut: saved.statut, nom_contact: saved.nom_contact }
      })
      if (form.visit_plan_id) {
        await supabase.from('visit_plans').update({ statut: 'done' }).eq('id', form.visit_plan_id)
      }
    }

    setSaving(false)
    setSuccess(true)
    resetForm()
    await fetchData()
    setTimeout(() => { setPage('accueil'); setSuccess(false) }, 1500)
  }

  const startVisiteFromPlan = (plan) => {
    setVisitStartedAt(new Date().toISOString())
    setForm(f => ({
      ...f,
      visit_plan_id: plan.id,
      plan_visit_type: plan.visit_type || '',
      healthcare_professional_id: plan.healthcare_professional_id,
      establishment_id: plan.establishment_id || '',
      campaign_id: plan.campaign_id || '',
      nom_contact: `${plan.healthcare_professionals?.prenom} ${plan.healthcare_professionals?.nom}`,
      type_lieu: plan.establishments?.nom || '',
      type: 'immediate'
    }))
    setPage('visite')
  }

  if (loading) return (
    <div className="min-h-screen bg-[#172B4D] flex items-center justify-center">
      <p className="text-[#5FB89B] font-medium">Chargement...</p>
    </div>
  )

  if (selectedVisite) return (
    <VisiteDetail
      visite={selectedVisite}
      profile={profile}
      onBack={() => { setSelectedVisite(null); fetchData() }}
    />
  )

  if (showProfil) return (
    <ProfilDelegue profile={profile} onBack={() => setShowProfil(false)} />
  )

  const todayStr = new Date().toISOString().slice(0, 10)
  const moisStr = todayStr.slice(0, 7)
  const todayVisites = visites.filter(v => v.created_at?.slice(0, 10) === todayStr)
  const visitesDuMois = visites.filter(v => v.created_at?.slice(0, 7) === moisStr && v.statut === 'Réalisée').length
  const todayAgenda = agenda.filter(a => a.planned_date === todayStr)
  const upcomingAgenda = agenda.filter(a => a.planned_date > todayStr).slice(0, 5)
  // Visites planifiées dans le passé et jamais réalisées : avant, elles disparaissaient
  // de l'agenda sans que le délégué le sache.
  const overdueAgenda = agenda.filter(a => a.planned_date < todayStr)
  const agendaBadge = overdueAgenda.length + todayAgenda.length
  // Prochaine visite à faire : d'abord les retards, puis aujourd'hui, puis la suivante
  const prochaine = overdueAgenda[0] || todayAgenda[0] || upcomingAgenda[0] || null
  const prochaineStatut = !prochaine ? null
    : prochaine.planned_date < todayStr ? 'retard'
    : prochaine.planned_date === todayStr ? 'jour' : 'avenir'

  const prenom = profile.delegates?.prenom || ''
  const initiales = `${profile.delegates?.prenom?.[0] || ''}${profile.delegates?.nom?.[0] || ''}`.toUpperCase()
  const salut = new Date().getHours() < 18 ? 'Bonjour' : 'Bonsoir'
  const dateDuJour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  const pctObjectif = objectifMois ? Math.min(Math.round((visitesDuMois / objectifMois) * 100), 100) : null
  const couleurNiveau = (pct) => pct >= 80 ? '#15803D' : pct >= 50 ? '#F59E0B' : '#DC2626'

  const TYPES_LIEU = ['CSRef', 'CSCom', 'Clinique', 'Cabinet de santé', 'Hôpital', 'Pharmacie', 'Autre']
  const TITRES = ['Médecin généraliste', 'Spécialiste', 'Pharmacien', 'Infirmier', 'Directeur', 'Autre']
  const POTENTIAL_COLORS = {
    A: 'bg-[#FDE8E8] text-[#DC2626]',
    B: 'bg-[#FEF3E2] text-[#B45309]',
    C: 'bg-[#EEF1F4] text-[#5B6B85]'
  }
  const STATUT_COLORS = {
    'Réalisée': 'bg-[#E7F5EF] text-[#087F5B]',
    'Planifiée': 'bg-[#FEF3E2] text-[#B45309]',
    'Non aboutie': 'bg-[#FDE8E8] text-[#DC2626]'
  }
  const CONFIDENCE_COLORS = {
    validated: 'bg-[#E9F9EE] text-[#15803D]',
    to_check: 'bg-[#FEF3E2] text-[#B45309]',
    suspicious: 'bg-[#FDE8E8] text-[#DC2626]'
  }
  const TYPE_ICONS = {
    pdf: 'ti-file-type-pdf', image: 'ti-photo', video: 'ti-movie', presentation: 'ti-presentation', document: 'ti-file-text'
  }
  const TYPE_COLORS_SUPPORT = {
    pdf: 'bg-[#FDE8E8] text-[#DC2626]',
    image: 'bg-[#E8F0FE] text-[#2563EB]',
    video: 'bg-[#E7F5EF] text-[#087F5B]',
    presentation: 'bg-[#FEF3E2] text-[#B45309]',
    document: 'bg-[#EEF1F4] text-[#5B6B85]'
  }

  // Petites briques réutilisées
  const Info = ({ icon, children, className = 'text-[#5B6B85]' }) => (
    <p className={`text-xs flex items-center gap-1.5 mt-0.5 ${className}`}>
      <i className={`ti ${icon} text-sm`}></i>
      <span className="min-w-0 truncate">{children}</span>
    </p>
  )
  const Vide = ({ icon, titre, texte }) => (
    <div className="bg-white rounded-2xl p-8 text-center border border-[#E1E7EC]">
      <span className="w-12 h-12 mx-auto rounded-2xl bg-[#F0F2F5] text-[#5B6B85] flex items-center justify-center text-2xl mb-3">
        <i className={`ti ${icon}`}></i>
      </span>
      <p className="text-[#172B4D] text-sm font-semibold">{titre}</p>
      {texte && <p className="text-[#5B6B85] text-xs mt-1">{texte}</p>}
    </div>
  )
  const Titre = ({ children, className = 'text-[#5B6B85]' }) => (
    <p className={`text-xs font-bold uppercase tracking-wider mb-2 ${className}`}>{children}</p>
  )
  const label = 'text-xs font-semibold text-[#5B6B85] uppercase tracking-wide'
  const champ = 'w-full mt-1 p-3 rounded-xl border border-[#E1E7EC] bg-white text-sm text-[#172B4D] focus:outline-none focus:border-[#087F5B]'

  const PlanCard = ({ a, ton }) => {
    const styles = {
      retard: { bord: 'border-l-[#DC2626]', btn: 'bg-[#DC2626] text-white', txt: 'Réaliser maintenant', date: 'text-[#DC2626]' },
      jour: { bord: 'border-l-[#F59E0B]', btn: 'bg-[#087F5B] text-white', txt: 'Démarrer', date: 'text-[#B45309]' },
      avenir: { bord: 'border-l-[#E1E7EC]', btn: 'bg-[#EAF6F1] text-[#087F5B]', txt: 'Démarrer maintenant', date: 'text-[#087F5B]' },
    }[ton]
    return (
      <div className={`bg-white rounded-2xl p-4 border border-[#E1E7EC] border-l-4 ${styles.bord}`}>
        <p className="font-semibold text-[#172B4D] text-sm">
          {a.healthcare_professionals?.prenom} {a.healthcare_professionals?.nom}
        </p>
        {ton !== 'jour' && (
          <Info icon="ti-calendar" className={`${styles.date} font-medium`}>
            {ton === 'retard' ? 'Prévue le ' : ''}{new Date(a.planned_date).toLocaleDateString('fr-FR')}
            {a.planned_time && ` à ${a.planned_time.slice(0, 5)}`}
          </Info>
        )}
        {ton === 'jour' && a.planned_time && <Info icon="ti-clock" className="text-[#B45309] font-medium">{a.planned_time.slice(0, 5)}</Info>}
        {a.establishments && <Info icon="ti-building-hospital">{a.establishments.nom}</Info>}
        {a.campaigns && <Info icon="ti-target">{a.campaigns.nom}</Info>}
        {a.planned_duration && <Info icon="ti-hourglass">{a.planned_duration} min</Info>}
        {['accompanied', 'coaching'].includes(a.visit_type) && (
          <Info icon="ti-users" className="text-[#2563EB] font-medium">
            {a.visit_type === 'coaching' ? 'Visite de coaching' : 'Visite accompagnée'}
          </Info>
        )}
        {a.notes && <p className="text-xs text-[#5B6B85] italic mt-1">{a.notes}</p>}
        <button onClick={() => startVisiteFromPlan(a)}
          className={`mt-3 w-full py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 ${styles.btn}`}>
          <i className="ti ti-player-play text-base"></i> {styles.txt}
        </button>
      </div>
    )
  }

  if (page === 'extranet' && extranetAccess) return <Extranet profile={profile} onBack={() => setPage('plus')} />
  if (page === 'ventes') return <MesVentes onBack={() => setPage('accueil')} />

  const NAV = [
    { id: 'accueil', icon: 'ti-home', label: 'Accueil' },
    { id: 'agenda', icon: 'ti-calendar', label: 'Agenda', badge: agendaBadge },
    { id: 'visite', icon: 'ti-plus', label: 'Visite', central: true },
    { id: 'portefeuille', icon: 'ti-users', label: 'Cibles' },
    { id: 'plus', icon: 'ti-menu-2', label: 'Plus', match: ['plus', 'historique', 'supports'] },
  ]

  return (
    <div className="min-h-screen bg-[#F4F7F9]" style={{ paddingBottom: `calc(${NAV_HEIGHT + 16}px + env(safe-area-inset-bottom, 0px))` }}>
      {/* En-tête */}
      <div className="bg-[#172B4D] px-4 py-3 flex items-center justify-between gap-3"
        style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}>
        <div className="flex items-center gap-2.5 min-w-0">
          <i className="ti ti-medical-cross text-[22px] text-[#5FD9AE]"></i>
          <div className="min-w-0">
            <h1 className="text-white font-bold text-base leading-tight">MedTrack</h1>
            <p className="text-[#9AA9C2] text-[11px] font-semibold uppercase tracking-wide truncate">
              {profile.delegates?.prenom} {profile.delegates?.nom}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={fetchData} disabled={refreshing} title="Actualiser" aria-label="Actualiser"
            className="w-10 h-10 rounded-xl text-[#D7DEEA] flex items-center justify-center text-xl active:bg-white/10">
            <i className={`ti ti-refresh ${refreshing ? 'animate-spin' : ''}`}></i>
          </button>
          <button onClick={() => setShowProfil(true)} aria-label="Mon profil"
            className="relative w-9 h-9 rounded-full bg-[#087F5B] flex items-center justify-center font-bold text-white text-sm ml-1">
            {initiales}
            {/* Point vert = position GPS trouvée ; orange = en attente */}
            <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#172B4D] ${position ? 'bg-[#22C55E]' : 'bg-[#F59E0B]'}`} />
          </button>
        </div>
      </div>

      {/* Bandeaux d'état : seulement quand il y a quelque chose à signaler */}
      {!position && (
        <div className="bg-[#FEF3E2] border-b border-[#F59E0B]/30 px-4 py-2 flex items-center gap-2">
          <i className="ti ti-map-pin-off text-[#B45309]"></i>
          <span className="text-xs text-[#92400E] font-medium">Position GPS en attente — activez la localisation du téléphone</span>
        </div>
      )}
      {loadError && (
        <div className="bg-[#FDE8E8] border-b border-[#DC2626]/20 px-4 py-2.5 flex items-center justify-between gap-3">
          <p className="text-xs text-[#DC2626] font-semibold flex items-center gap-1.5"><i className="ti ti-alert-triangle"></i>{loadError}</p>
          <button onClick={fetchData} className="text-xs bg-[#DC2626] text-white px-2.5 py-1 rounded-lg font-semibold flex-shrink-0">
            Réessayer
          </button>
        </div>
      )}
      {!navigator.onLine && (
        <div className="bg-[#DC2626] px-4 py-2 text-xs font-medium flex items-center justify-between gap-2">
          <span className="text-white flex items-center gap-1.5"><i className="ti ti-wifi-off"></i> Hors ligne</span>
          {offlineStats && (
            <span className="text-white text-[11px] opacity-90 text-right">
              {offlineStats.agenda} RDV · {offlineStats.portfolio} cibles · {offlineStats.produits} produits en cache
            </span>
          )}
        </div>
      )}
      {pendingCount > 0 && navigator.onLine && (
        <div className="bg-[#F59E0B] px-4 py-2 text-xs font-medium flex items-center justify-between">
          <span className="text-white flex items-center gap-1.5"><i className="ti ti-cloud-upload"></i> {pendingCount} visite(s) en attente d'envoi</span>
          <button onClick={syncPendingVisites} disabled={syncing}
            className="bg-white text-[#B45309] px-3 py-1 rounded-lg text-xs font-semibold">
            {syncing ? '...' : 'Envoyer'}
          </button>
        </div>
      )}

      {/* ACCUEIL — « Ma journée » */}
      {page === 'accueil' && (
        <div className="p-4 flex flex-col gap-5">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#172B4D]">{salut}{prenom ? ` ${prenom}` : ''}</h2>
              <p className="text-xs text-[#5B6B85] capitalize">{dateDuJour}</p>
            </div>
            {!loadError && lastUpdate && (
              <p className="text-[11px] text-[#5B6B85] flex items-center gap-1">
                <i className="ti ti-circle-check text-[#15803D]"></i>
                {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
          </div>

          {overdueAgenda.length > 0 && (
            <button onClick={() => setPage('agenda')}
              className="bg-[#FDE8E8] border border-[#DC2626]/20 rounded-2xl px-4 py-3 flex items-center gap-3 text-left">
              <span className="w-9 h-9 rounded-xl bg-[#DC2626] text-white flex items-center justify-center text-lg flex-shrink-0">
                <i className="ti ti-alarm"></i>
              </span>
              <span className="flex-1">
                <span className="block text-sm font-bold text-[#991B1B]">
                  {overdueAgenda.length} visite{overdueAgenda.length > 1 ? 's' : ''} en retard
                </span>
                <span className="block text-xs text-[#B91C1C]">Prévue{overdueAgenda.length > 1 ? 's' : ''} les jours passés, pas encore réalisée{overdueAgenda.length > 1 ? 's' : ''}</span>
              </span>
              <i className="ti ti-chevron-right text-[#DC2626] text-lg"></i>
            </button>
          )}

          {/* Prochaine visite */}
          <div>
            <Titre>Prochaine visite</Titre>
            {prochaine ? (
              <PlanCard a={prochaine} ton={prochaineStatut} />
            ) : (
              <Vide icon="ti-calendar-check" titre="Rien de planifié pour l'instant"
                texte="Vous pouvez visiter une cible de votre portefeuille." />
            )}
          </div>

          <button onClick={() => setPage('visite')}
            className="w-full bg-[#087F5B] text-white font-semibold py-4 rounded-2xl text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99]">
            <i className="ti ti-plus text-lg"></i> Nouvelle visite
          </button>

          {/* Mon mois */}
          <div>
            <Titre>Mon activité</Titre>
            <div className="bg-white rounded-2xl p-4 border border-[#E1E7EC]">
              <div className="flex items-baseline justify-between">
                <p className="text-sm font-semibold text-[#172B4D]">Visites réalisées ce mois</p>
                <p className="text-sm text-[#5B6B85]">
                  <span className="text-xl font-bold text-[#172B4D]">{visitesDuMois}</span>
                  {objectifMois ? ` / ${objectifMois}` : ''}
                </p>
              </div>
              {pctObjectif !== null ? (
                <>
                  <div className="bg-[#F0F2F5] rounded-full h-2 mt-3 overflow-hidden">
                    <div className="h-2 rounded-full transition-all" style={{ width: `${pctObjectif}%`, background: couleurNiveau(pctObjectif) }} />
                  </div>
                  <p className="text-xs text-[#5B6B85] mt-2">{pctObjectif}% de l'objectif du mois</p>
                </>
              ) : (
                <p className="text-xs text-[#5B6B85] mt-1">Pas d'objectif fixé ce mois-ci</p>
              )}
              <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-[#F0F2F5]">
                {[
                  { v: todayVisites.length, l: "Aujourd'hui", go: 'historique' },
                  { v: agenda.length, l: 'Planifiées', go: 'agenda' },
                  { v: portfolio.length, l: 'Cibles', go: 'portefeuille' },
                ].map(s => (
                  <button key={s.l} onClick={() => setPage(s.go)} className="text-center rounded-xl py-1 active:bg-[#F4F7F9]">
                    <p className="text-xl font-bold text-[#172B4D]">{s.v}</p>
                    <p className="text-[11px] text-[#5B6B85] font-medium">{s.l}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <CarteVentes onOpen={() => setPage('ventes')} />

          {todayVisites.length > 0 && (
            <div>
              <Titre>Réalisées aujourd'hui</Titre>
              <div className="flex flex-col gap-2">
                {todayVisites.map(v => (
                  <button key={v.id} onClick={() => setSelectedVisite(v)} className="bg-white rounded-2xl p-4 border border-[#E1E7EC] text-left">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[#172B4D] text-sm truncate">{v.nom_contact || '—'}</p>
                      <span className={`text-xs font-semibold px-2 py-1 rounded-full flex-shrink-0 ${STATUT_COLORS[v.statut] || 'bg-[#EEF1F4] text-[#5B6B85]'}`}>
                        {v.statut}
                      </span>
                    </div>
                    <p className="text-xs text-[#5B6B85] mt-1 truncate">{v.type_lieu} · {v.produit}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* AGENDA */}
      {page === 'agenda' && (
        <div className="p-4 flex flex-col gap-5">
          <h2 className="text-lg font-bold text-[#172B4D]">
            Mon agenda <span className="text-sm font-medium text-[#5B6B85]">· {agenda.length} visite{agenda.length > 1 ? 's' : ''}</span>
          </h2>
          {agenda.length === 0 ? (
            <Vide icon="ti-calendar" titre="Aucune visite planifiée" texte="Les visites prévues par votre manager apparaîtront ici." />
          ) : (
            <>
              {overdueAgenda.length > 0 && (
                <div>
                  <Titre className="text-[#DC2626]">En retard ({overdueAgenda.length})</Titre>
                  <div className="flex flex-col gap-3">
                    {overdueAgenda.map(a => <PlanCard key={a.id} a={a} ton="retard" />)}
                  </div>
                </div>
              )}
              {todayAgenda.length > 0 && (
                <div>
                  <Titre className="text-[#B45309]">Aujourd'hui ({todayAgenda.length})</Titre>
                  <div className="flex flex-col gap-3">
                    {todayAgenda.map(a => <PlanCard key={a.id} a={a} ton="jour" />)}
                  </div>
                </div>
              )}
              {upcomingAgenda.length > 0 && (
                <div>
                  <Titre className="text-[#087F5B]">À venir</Titre>
                  <div className="flex flex-col gap-3">
                    {upcomingAgenda.map(a => <PlanCard key={a.id} a={a} ton="avenir" />)}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* PORTEFEUILLE */}
      {page === 'portefeuille' && (
        <div className="p-4 flex flex-col gap-3">
          <h2 className="text-lg font-bold text-[#172B4D]">
            Mes cibles <span className="text-sm font-medium text-[#5B6B85]">· {portfolio.length}</span>
          </h2>
          {portfolio.length === 0 ? (
            <Vide icon="ti-users" titre="Aucune cible assignée" texte="Votre manager configurera votre portefeuille." />
          ) : (
            portfolio.map(p => {
              const pro = p.commercial_targets?.healthcare_professionals
              if (!pro) return null
              return (
                <div key={p.id} className="bg-white rounded-2xl p-4 border border-[#E1E7EC]">
                  <div className="flex items-start gap-3">
                    <span className={`w-8 h-8 rounded-xl text-xs font-bold flex items-center justify-center flex-shrink-0 ${POTENTIAL_COLORS[p.priority] || POTENTIAL_COLORS.C}`}>
                      {p.priority}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-[#172B4D] text-sm">{pro.prenom} {pro.nom}</p>
                      {pro.specialite && <p className="text-xs text-[#5B6B85]">{pro.specialite}</p>}
                      {pro.establishments && <Info icon="ti-building-hospital">{pro.establishments.nom}</Info>}
                      {p.campaigns && <Info icon="ti-target">{p.campaigns.nom}</Info>}
                      <div className="flex gap-2 mt-2 flex-wrap">
                        <span className="text-xs bg-[#E8F0FE] text-[#2563EB] font-medium px-2 py-0.5 rounded-full">
                          {p.visit_frequency}x/mois
                        </span>
                        <span className="text-xs bg-[#EEF1F4] text-[#5B6B85] font-medium px-2 py-0.5 rounded-full">
                          {p.visits_done || 0} visite{(p.visits_done || 0) > 1 ? 's' : ''} réalisée{(p.visits_done || 0) > 1 ? 's' : ''}
                        </span>
                      </div>
                    </div>
                    <button onClick={() => {
                      setForm(f => ({
                        ...f,
                        healthcare_professional_id: pro.id,
                        nom_contact: `${pro.prenom} ${pro.nom}`,
                        campaign_id: p.campaign_id || ''
                      }))
                      setPage('visite')
                    }} className="bg-[#087F5B] text-white px-3 py-2 rounded-xl text-xs font-semibold flex-shrink-0">
                      Visiter
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {/* NOUVELLE VISITE */}
      {page === 'visite' && (
        <div className="p-4 flex flex-col gap-4">
          <h2 className="text-lg font-bold text-[#172B4D]">Nouvelle visite</h2>

          {success && (
            <div className="bg-[#E7F5EF] border border-[#087F5B]/20 rounded-2xl p-4 flex items-center justify-center gap-2">
              <i className="ti ti-circle-check text-xl text-[#087F5B]"></i>
              <p className="text-[#087F5B] font-semibold">Visite enregistrée !</p>
            </div>
          )}

          {form.visit_plan_id && (
            <div className="bg-[#E8F0FE] border border-[#2563EB]/20 rounded-xl p-3 flex items-center gap-2">
              <i className="ti ti-calendar-check text-[#2563EB]"></i>
              <p className="text-xs text-[#2563EB] font-medium">Visite liée à votre agenda</p>
            </div>
          )}

          <div>
            <label className={label}>Type de visite</label>
            <select value={form.type} onChange={e => set('type', e.target.value)} className={champ}>
              <option value="immediate">Visite immédiate</option>
              <option value="planifiee">Planifier pour plus tard</option>
            </select>
          </div>

          {form.type === 'planifiee' && (
            <div>
              <label className={label}>Date et heure prévue</label>
              <input type="datetime-local" value={form.date_prevue} onChange={e => set('date_prevue', e.target.value)} className={champ} />
            </div>
          )}

          <div>
            <label className={label}>Type de lieu *</label>
            <select value={form.type_lieu} onChange={e => set('type_lieu', e.target.value)} className={champ}>
              <option value="">Sélectionner le lieu</option>
              {form.type_lieu && !TYPES_LIEU.includes(form.type_lieu) && <option>{form.type_lieu}</option>}
              {TYPES_LIEU.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>

          <div>
            <label className={label}>Nom du contact *</label>
            <input value={form.nom_contact} onChange={e => set('nom_contact', e.target.value)} className={champ} placeholder="Nom et prénom" />
          </div>

          <div>
            <label className={label}>Titre / Fonction</label>
            <select value={form.titre_contact} onChange={e => set('titre_contact', e.target.value)} className={champ}>
              <option value="">Sélectionner</option>
              {TITRES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>

          <div>
            <label className={label}>Téléphone</label>
            <input type="tel" value={form.telephone_contact} onChange={e => set('telephone_contact', e.target.value)} className={champ} placeholder="00223XXXXXXXX" />
          </div>

          <div>
            <label className={label}>Produits présentés *</label>
            <div className="mt-1 flex flex-col gap-2">
              <select onChange={e => { if (e.target.value) toggleProduit(e.target.value) }} className={champ.replace('mt-1 ', '')} value="">
                <option value="">Sélectionner un produit...</option>
                {produits.filter(p => !form.produits_ids.includes(p.id)).map(p => (
                  <option key={p.id} value={p.id}>{p.nom}</option>
                ))}
              </select>
              {form.produits_ids.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {form.produits_ids.map(id => {
                    const p = produits.find(x => x.id === id)
                    return p ? (
                      <div key={id} className="flex items-center gap-1 bg-[#087F5B] text-white pl-3 pr-1.5 py-1.5 rounded-lg text-xs font-medium">
                        <span>{p.nom}</span>
                        <button onClick={() => toggleProduit(id)} aria-label={`Retirer ${p.nom}`} className="w-5 h-5 flex items-center justify-center">
                          <i className="ti ti-x"></i>
                        </button>
                      </div>
                    ) : null
                  })}
                </div>
              )}
            </div>
          </div>

          {form.type === 'immediate' && (
            <div>
              <label className={label}>Statut</label>
              <select value={form.statut} onChange={e => set('statut', e.target.value)} className={champ}>
                <option>Réalisée</option>
                <option>Non aboutie</option>
              </select>
            </div>
          )}

          <div>
            <label className={label}>Note / Compte-rendu</label>
            <textarea value={form.note} onChange={e => set('note', e.target.value)}
              className={`${champ} h-24 resize-none`} placeholder="Observations, prochaines étapes..." />
          </div>

          {/* Photo */}
          <div>
            <label className={label}>Photo de la visite</label>
            <input ref={photoRef} type="file" accept="image/*" capture="environment"
              onChange={e => {
                const file = e.target.files[0]
                if (file) {
                  photoFileRef.current = file
                  set('photoPreview', URL.createObjectURL(file))
                }
              }}
              className="hidden" />
            {form.photoPreview ? (
              <div className="mt-2 relative">
                <img src={form.photoPreview} alt="Aperçu" className="w-full h-40 object-cover rounded-xl" />
                <button onClick={() => { photoFileRef.current = null; set('photoPreview', null) }} aria-label="Retirer la photo"
                  className="absolute top-2 right-2 bg-[#DC2626] text-white w-8 h-8 rounded-lg flex items-center justify-center">
                  <i className="ti ti-x"></i>
                </button>
              </div>
            ) : (
              <button onClick={() => photoRef.current.click()}
                className="w-full mt-1 border-2 border-dashed border-[#D5DDE5] rounded-xl p-4 text-[#5B6B85] text-sm flex items-center justify-center gap-2 bg-white">
                <i className="ti ti-camera text-xl"></i> Prendre une photo
              </button>
            )}
          </div>

          {/* GPS */}
          <div className={`rounded-xl p-3 flex items-center gap-2 border ${position ? 'bg-[#E7F5EF] border-[#087F5B]/20' : 'bg-[#FEF3E2] border-[#F59E0B]/30'}`}>
            <i className={`ti ${position ? 'ti-map-pin-check text-[#087F5B]' : 'ti-map-pin-off text-[#B45309]'} text-lg`}></i>
            <p className={`text-xs font-medium ${position ? 'text-[#087F5B]' : 'text-[#92400E]'}`}>
              {position ? 'Position enregistrée avec la visite' : 'GPS non disponible — la visite sera moins bien notée'}
            </p>
          </div>

          <button onClick={handleSave} disabled={saving}
            className="w-full bg-[#087F5B] text-white font-semibold py-4 rounded-2xl text-sm flex items-center justify-center gap-2 disabled:opacity-60">
            <i className={`ti ${saving ? 'ti-loader-2 animate-spin' : 'ti-device-floppy'} text-lg`}></i>
            {saving ? 'Enregistrement...' : 'Enregistrer la visite'}
          </button>
        </div>
      )}

      {/* PLUS */}
      {page === 'plus' && (
        <div className="p-4 flex flex-col gap-3">
          <h2 className="text-lg font-bold text-[#172B4D]">Plus</h2>
          <div className="bg-white rounded-2xl border border-[#E1E7EC] divide-y divide-[#F0F2F5] overflow-hidden">
            {[
              { id: 'historique', icon: 'ti-history', label: 'Historique de mes visites', info: `${visites.length} visite${visites.length > 1 ? 's' : ''}`, tone: 'bg-[#EAF6F1] text-[#087F5B]' },
              { id: 'ventes', icon: 'ti-building-store', label: 'Ventes de ma zone', info: 'Boîtes, produits et pharmacies', tone: 'bg-[#EAF6F1] text-[#087F5B]' },
              { id: 'supports', icon: 'ti-books', label: 'Supports de présentation', info: `${supports.length} disponible${supports.length > 1 ? 's' : ''}`, tone: 'bg-[#FEF6E7] text-[#B45309]' },
              ...(extranetAccess ? [{ id: 'extranet', icon: 'ti-world', label: 'Extranet', info: 'Documents partagés', tone: 'bg-[#EDF3FE] text-[#2563EB]' }] : []),
              { id: '_profil', icon: 'ti-user-circle', label: 'Mon profil', info: 'Informations du compte', tone: 'bg-[#F3EEFF] text-[#7C3AED]' },
            ].map(it => (
              <button key={it.id} onClick={() => it.id === '_profil' ? setShowProfil(true) : setPage(it.id)}
                className="w-full flex items-center gap-3 px-4 py-3.5 text-left active:bg-[#F4F7F9]">
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0 ${it.tone}`}>
                  <i className={`ti ${it.icon}`}></i>
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-[#172B4D]">{it.label}</span>
                  <span className="block text-xs text-[#5B6B85]">{it.info}</span>
                </span>
                <i className="ti ti-chevron-right text-[#98A2B3] text-lg"></i>
              </button>
            ))}
          </div>
          <button onClick={() => supabase.auth.signOut()}
            className="bg-white rounded-2xl border border-[#E1E7EC] px-4 py-3.5 flex items-center gap-3 text-[#DC2626] text-sm font-semibold">
            <span className="w-10 h-10 rounded-xl bg-[#FDE8E8] flex items-center justify-center text-xl"><i className="ti ti-logout"></i></span>
            Se déconnecter
          </button>
        </div>
      )}

      {/* HISTORIQUE */}
      {page === 'historique' && (
        <div className="p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <button onClick={() => setPage('plus')} aria-label="Retour" className="w-9 h-9 rounded-xl bg-white border border-[#E1E7EC] flex items-center justify-center text-[#172B4D]">
              <i className="ti ti-arrow-left"></i>
            </button>
            <h2 className="text-lg font-bold text-[#172B4D]">Historique <span className="text-sm font-medium text-[#5B6B85]">· {visites.length}</span></h2>
          </div>
          {visites.length === 0 ? (
            <Vide icon="ti-history" titre="Aucune visite enregistrée" />
          ) : (
            visites.map(v => (
              <div key={v.id} className="bg-white rounded-2xl p-4 border border-[#E1E7EC]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="font-semibold text-[#172B4D] text-sm truncate">{v.nom_contact || '—'}</p>
                  <span className={`text-xs font-semibold px-2 py-1 rounded-full flex-shrink-0 ${STATUT_COLORS[v.statut] || 'bg-[#EEF1F4] text-[#5B6B85]'}`}>
                    {v.statut}
                  </span>
                </div>
                {v.titre_contact && <p className="text-xs text-[#5B6B85]">{v.titre_contact}</p>}
                {v.type_lieu && <Info icon="ti-building-hospital">{v.type_lieu}</Info>}
                {v.produit && <Info icon="ti-pill" className="text-[#087F5B] font-medium">{v.produit}</Info>}
                {v.photo_url && <PhotoVisite value={v.photo_url} />}
                {v.note && <p className="text-xs text-[#5B6B85] italic mt-1">{v.note}</p>}
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-xs text-[#5B6B85]">{v.created_at ? new Date(v.created_at).toLocaleDateString('fr-FR') : ''}</span>
                  {v.confidence_score !== null && v.confidence_score !== undefined && (
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${CONFIDENCE_COLORS[v.confidence_status] || 'bg-[#EEF1F4] text-[#5B6B85]'}`}>
                      {v.confidence_score} pts
                    </span>
                  )}
                </div>
                <button onClick={() => setSelectedVisite(v)}
                  className="w-full mt-3 bg-[#172B4D] text-white font-semibold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5">
                  <i className="ti ti-file-text text-sm"></i> Compte rendu
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* SUPPORTS */}
      {page === 'supports' && (
        <div className="p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <button onClick={() => setPage('plus')} aria-label="Retour" className="w-9 h-9 rounded-xl bg-white border border-[#E1E7EC] flex items-center justify-center text-[#172B4D]">
              <i className="ti ti-arrow-left"></i>
            </button>
            <h2 className="text-lg font-bold text-[#172B4D]">Supports <span className="text-sm font-medium text-[#5B6B85]">· {supports.length}</span></h2>
          </div>
          {supports.length === 0 ? (
            <Vide icon="ti-books" titre="Aucun support disponible" />
          ) : (
            supports.map(s => (
              <div key={s.id} className="bg-white rounded-2xl p-4 border border-[#E1E7EC]">
                <div className="flex items-start gap-3">
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0 ${TYPE_COLORS_SUPPORT[s.type] || TYPE_COLORS_SUPPORT.document}`}>
                    <i className={`ti ${TYPE_ICONS[s.type] || 'ti-file'}`}></i>
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-[#172B4D] text-sm truncate">{s.nom}</p>
                    {s.laboratoires && <Info icon="ti-flask">{s.laboratoires.nom}</Info>}
                    {s.produits && <Info icon="ti-pill">{s.produits.nom}</Info>}
                    <div className="flex gap-2 mt-1">
                      <span className="text-xs text-[#5B6B85]">v{s.version}</span>
                      {s.is_offline && (
                        <span className="text-xs bg-[#E8F0FE] text-[#2563EB] font-medium px-2 py-0.5 rounded-full flex items-center gap-1">
                          <i className="ti ti-download"></i> Hors ligne
                        </span>
                      )}
                    </div>
                  </div>
                  <a href={s.file_url} target="_blank" rel="noreferrer"
                    className="bg-[#087F5B] text-white px-3 py-2 rounded-xl text-xs font-semibold flex-shrink-0">
                    Ouvrir
                  </a>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Barre de navigation en bas — à portée du pouce */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#E1E7EC] z-40"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)', boxShadow: '0 -3px 12px rgba(23,43,77,0.06)' }}>
        <div className="flex max-w-xl mx-auto" style={{ height: NAV_HEIGHT }}>
          {NAV.map(n => {
            const active = (n.match || [n.id]).includes(page)
            if (n.central) return (
              <button key={n.id} onClick={() => { setPage('visite'); setSuccess(false) }}
                className="flex-1 flex flex-col items-center justify-center gap-0.5" aria-label="Nouvelle visite">
                <span className="w-12 h-12 -mt-6 rounded-2xl bg-[#087F5B] text-white flex items-center justify-center text-2xl border-4 border-[#F4F7F9]"
                  style={{ boxShadow: '0 4px 12px rgba(8,127,91,0.35)' }}>
                  <i className={`ti ${n.icon}`}></i>
                </span>
                <span className={`text-[11px] font-semibold ${active ? 'text-[#087F5B]' : 'text-[#5B6B85]'}`}>{n.label}</span>
              </button>
            )
            return (
              <button key={n.id} onClick={() => { setPage(n.id); setSuccess(false) }}
                className="flex-1 flex flex-col items-center justify-center gap-1 relative">
                <span className={`w-12 h-7 rounded-full flex items-center justify-center text-[22px] transition-colors ${active ? 'bg-[#EAF6F1] text-[#087F5B]' : 'text-[#5B6B85]'}`}>
                  <i className={`ti ${n.icon}`}></i>
                </span>
                <span className={`text-[11px] ${active ? 'font-bold text-[#087F5B]' : 'font-semibold text-[#5B6B85]'}`}>{n.label}</span>
                {n.badge > 0 && (
                  <span className="absolute top-1.5 left-1/2 ml-2 min-w-[17px] h-[17px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center">
                    {n.badge > 9 ? '9+' : n.badge}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}

// Photo de visite : lien temporaire demandé au serveur, réservé à l'agence
function PhotoVisite({ value }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let actif = true
    getFileUrl('PHOTOS', value).then(u => { if (actif) setUrl(u) })
    return () => { actif = false }
  }, [value])
  if (!url) return <div className="w-full h-32 rounded-xl mt-2 bg-[#EEF1F4]" />
  return (
    <img src={url} alt="Photo de la visite" className="w-full h-32 object-cover rounded-xl mt-2 cursor-pointer"
      onClick={() => window.open(url, '_blank')} />
  )
}