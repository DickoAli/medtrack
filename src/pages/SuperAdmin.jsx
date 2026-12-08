import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import { createAccount } from '../createAccount'
import GestionAgences from './GestionAgences'
import Fichiers from './Fichiers'
import Referentiels from './Referentiels'

export default function SuperAdmin({ session, profile }) {
  const [stats, setStats] = useState({ agences: 0, delegates: 0, visites: 0, visitesToday: 0 })
  const [demandes, setDemandes] = useState([])
  const [agences, setAgences] = useState([])
  const [labos, setLabos] = useState([])
  const [recentVisites, setRecentVisites] = useState([])
  const [page, setPage] = useState('dashboard')
  const [tab, setTab] = useState('overview')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [lastRefresh, setLastRefresh] = useState(new Date())
  const [newPassword, setNewPassword] = useState('')
  const [resetting, setResetting] = useState(null)
  const [successMsg, setSuccessMsg] = useState('')
  const [showLaboForm, setShowLaboForm] = useState(false)
  const [savingLabo, setSavingLabo] = useState(false)
  const [laboForm, setLaboForm] = useState({
    email: '', password: '', laboratoire_id: '', agence_id: ''
  })

  // ===== Compte Country Manager — sommet de la hiérarchie d'une agence,
  // créé uniquement par le Superadmin (jamais par un rôle inférieur) =====
  const [showCmForm, setShowCmForm] = useState(false)
  const [savingCm, setSavingCm] = useState(false)
  const [cmForm, setCmForm] = useState({
    email: '', password: '', nom: '', prenom: '', telephone: '', agence_id: ''
  })

  useEffect(() => {
    fetchAll()
    const interval = setInterval(fetchAll, 30000)
    return () => clearInterval(interval)
  }, [])

  const fetchAll = async () => {
    setRefreshing(true)
    const todayStr = new Date().toISOString().slice(0, 10)

    const [
      { count: agencesCount },
      { count: delegatesCount },
      { count: visitesCount },
      { count: visitesTodayCount },
      { data: demandesData },
      { data: agencesData },
      { data: labosData },
      { data: recentData },
    ] = await Promise.all([
      supabase.from('agences').select('*', { count: 'exact', head: true }),
      supabase.from('delegates').select('*', { count: 'exact', head: true }),
      supabase.from('visites').select('*', { count: 'exact', head: true }),
      supabase.from('visites').select('*', { count: 'exact', head: true }).gte('created_at', todayStr),
      supabase.from('demandes_reset').select('*').eq('statut', 'en_attente').order('created_at', { ascending: false }),
      supabase.from('agences').select('*').order('created_at', { ascending: false }),
      supabase.from('laboratoires').select('*, agences(nom)').order('nom'),
      supabase.from('visites').select('*, delegates(nom, prenom), agences(nom)').order('created_at', { ascending: false }).limit(10),
    ])

    setStats({
      agences: agencesCount || 0,
      delegates: delegatesCount || 0,
      visites: visitesCount || 0,
      visitesToday: visitesTodayCount || 0
    })
    setDemandes(demandesData || [])
    setAgences(agencesData || [])
    setLabos(labosData || [])
    setRecentVisites(recentData || [])
    setRefreshing(false)
    setLoading(false)
    setLastRefresh(new Date())
  }

  const handleReset = async (demande) => {
    if (!newPassword || newPassword.length < 6) {
      alert('Le mot de passe doit contenir au moins 6 caractères')
      return
    }
    setResetting(demande.id)
    const { error } = await supabase.rpc('reset_user_password_by_email', {
      user_email: demande.email,
      new_password: newPassword
    })
    if (error) {
      setResetting(null)
      alert('Le mot de passe n\'a pas été changé : ' + error.message)
      return
    }
    await supabase.from('demandes_reset').update({ statut: 'traite' }).eq('id', demande.id)
    setResetting(null)
    setNewPassword('')
    fetchAll()
    alert(`Mot de passe réinitialisé pour ${demande.email}`)
  }

  const handleCreateLaboAccount = async () => {
    if (!laboForm.email || !laboForm.password || !laboForm.laboratoire_id || !laboForm.agence_id) {
      alert('Tous les champs sont obligatoires')
      return
    }
    setSavingLabo(true)
    const { error } = await createAccount({
      role: 'client_labo',
      email: laboForm.email,
      password: laboForm.password,
      agence_id: laboForm.agence_id,
      laboratory_id: laboForm.laboratoire_id,
    })
    if (error) { alert('Erreur : ' + error); setSavingLabo(false); return }
    setSavingLabo(false)
    setShowLaboForm(false)
    setLaboForm({ email: '', password: '', laboratoire_id: '', agence_id: '' })
    setSuccessMsg('Compte laboratoire créé !')
    setTimeout(() => setSuccessMsg(''), 3000)
    fetchAll()
  }

  const handleCreateCountryManagerAccount = async () => {
    if (!cmForm.email || !cmForm.password || !cmForm.agence_id || !cmForm.nom || !cmForm.prenom) {
      alert('Tous les champs obligatoires (*) doivent être remplis')
      return
    }
    setSavingCm(true)

    const { error } = await createAccount({
      role: 'country_manager',
      email: cmForm.email,
      password: cmForm.password,
      agence_id: cmForm.agence_id,
      nom: cmForm.nom, prenom: cmForm.prenom, telephone: cmForm.telephone,
    })
    if (error) { alert('Erreur : ' + error); setSavingCm(false); return }

    setSavingCm(false)
    setShowCmForm(false)
    setCmForm({ email: '', password: '', nom: '', prenom: '', telephone: '', agence_id: '' })
    setSuccessMsg('Compte Country Manager créé !')
    setTimeout(() => setSuccessMsg(''), 3000)
    fetchAll()
  }

  const getExpirationInfo = (agence) => {
    if (!agence.date_expiration) return null
    const expiration = new Date(agence.date_expiration)
    const maintenant = new Date()
    const joursRestants = Math.ceil((expiration - maintenant) / (1000 * 60 * 60 * 24))
    return { expiration, joursRestants, estExpire: expiration < maintenant }
  }


  if (page === 'agences') return <GestionAgences onBack={() => setPage('dashboard')} profile={profile} />
  if (page === 'fichiers') return <Fichiers profile={profile} onBack={() => setPage('dashboard')} />
  if (page === 'referentiels') return <Referentiels profile={profile} onBack={() => setPage('dashboard')} />

  const salut = new Date().getHours() < 18 ? 'Bonjour' : 'Bonsoir'
  const dateDuJour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  const agencesAlerte = agences.filter(a => {
    const exp = getExpirationInfo(a)
    return exp && (exp.estExpire || exp.joursRestants <= 5)
  })

  const champ = 'w-full mt-1 p-3 rounded-xl border border-[#E1E7EC] bg-white text-sm text-[#172B4D] focus:outline-none focus:border-[#087F5B]'
  const Label = ({ children }) => <label className="text-xs font-semibold text-[#5B6B85] uppercase tracking-wide">{children}</label>
  const Titre = ({ children }) => <p className="text-xs font-bold text-[#5B6B85] uppercase tracking-wider mb-3">{children}</p>

  const Kpi = ({ label, value, icon, tone, sub }) => (
    <div className="bg-white rounded-2xl border border-[#E1E7EC] p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-[#5B6B85] font-semibold">{label}</p>
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-[17px] ${tone}`}><i className={`ti ${icon}`}></i></span>
      </div>
      <p className="text-[28px] font-extrabold text-[#172B4D] leading-tight mt-1.5">{value}</p>
      {sub && <p className="text-xs text-[#5B6B85] mt-1">{sub}</p>}
    </div>
  )

  const Action = ({ icon, label, info, tone, onClick }) => (
    <button onClick={onClick}
      className="bg-white rounded-2xl border border-[#E1E7EC] p-4 flex items-center gap-3 text-left hover:border-[#087F5B] hover:shadow-sm transition">
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-[21px] flex-shrink-0 ${tone}`}><i className={`ti ${icon}`}></i></span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-[#172B4D]">{label}</span>
        <span className="block text-xs text-[#5B6B85] mt-0.5">{info}</span>
      </span>
    </button>
  )

  const fermerLabo = () => { setShowLaboForm(false); setLaboForm({ email: '', password: '', laboratoire_id: '', agence_id: '' }) }
  const fermerCm = () => { setShowCmForm(false); setCmForm({ email: '', password: '', nom: '', prenom: '', telephone: '', agence_id: '' }) }

  const TABS = [
    { id: 'overview', label: 'Vue globale', icon: 'ti-layout-dashboard' },
    { id: 'agences', label: 'Agences', icon: 'ti-building', badge: agencesAlerte.length },
    { id: 'activite', label: 'Activité', icon: 'ti-activity' },
  ]
  // L'ancien onglet « Actions » est désormais intégré à la vue globale
  const ongletActif = tab === 'actions' ? 'overview' : tab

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
              <p className="text-[#9AA9C2] text-[11px] font-bold uppercase tracking-wide truncate">Super Admin</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <span className="hidden sm:inline text-[11px] text-[#8FA0BC] mr-1">
              Mis à jour à {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
            </span>
            <button onClick={fetchAll} disabled={refreshing} title="Actualiser" aria-label="Actualiser"
              className="w-10 h-10 rounded-xl text-[#D7DEEA] hover:bg-white/10 flex items-center justify-center text-xl">
              <i className={`ti ti-refresh ${refreshing ? 'animate-spin' : ''}`}></i>
            </button>
            <button onClick={() => supabase.auth.signOut()} title="Se déconnecter" aria-label="Se déconnecter"
              className="w-10 h-10 rounded-xl text-[#8FA0BC] hover:bg-white/10 flex items-center justify-center text-xl">
              <i className="ti ti-logout"></i>
            </button>
          </div>
        </div>
      </div>

      {successMsg && (
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 pt-4">
          <div className="bg-[#E7F5EF] border border-[#087F5B]/20 rounded-2xl p-3 flex items-center justify-center gap-2">
            <i className="ti ti-circle-check text-lg text-[#087F5B]"></i>
            <p className="text-[#087F5B] font-semibold text-sm">{successMsg}</p>
          </div>
        </div>
      )}

      {/* Fenêtre compte labo */}
      {showLaboForm && (
        <Modal titre="Nouveau compte laboratoire" sousTitre="Accès en lecture aux campagnes de ce laboratoire uniquement." onClose={fermerLabo}>
          <div>
            <Label>Agence *</Label>
            <select value={laboForm.agence_id}
              onChange={e => setLaboForm(f => ({ ...f, agence_id: e.target.value, laboratoire_id: '' }))} className={champ}>
              <option value="">Sélectionner une agence...</option>
              {agences.map(a => <option key={a.id} value={a.id}>{a.nom}</option>)}
            </select>
          </div>
          <div>
            <Label>Laboratoire *</Label>
            <select value={laboForm.laboratoire_id}
              onChange={e => setLaboForm(f => ({ ...f, laboratoire_id: e.target.value }))} className={champ}>
              <option value="">Sélectionner un laboratoire...</option>
              {labos.filter(l => !laboForm.agence_id || l.agence_id === laboForm.agence_id)
                .map(l => <option key={l.id} value={l.id}>{l.nom} — {l.agences?.nom}</option>)}
            </select>
          </div>
          <div>
            <Label>Email *</Label>
            <input type="email" value={laboForm.email} onChange={e => setLaboForm(f => ({ ...f, email: e.target.value }))}
              className={champ} placeholder="contact@laboratoire.com" />
          </div>
          <div>
            <Label>Mot de passe *</Label>
            <input type="password" value={laboForm.password} onChange={e => setLaboForm(f => ({ ...f, password: e.target.value }))}
              className={champ} placeholder="Min. 6 caractères" />
          </div>
          <div className="flex gap-3 pt-1">
            <button onClick={fermerLabo} className="flex-1 bg-[#EEF1F4] text-[#5B6B85] font-semibold py-3 rounded-xl text-sm">Annuler</button>
            <button onClick={handleCreateLaboAccount} disabled={savingLabo}
              className="flex-1 bg-[#087F5B] text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60">
              {savingLabo ? 'Création...' : 'Créer le compte'}
            </button>
          </div>
        </Modal>
      )}

      {/* Fenêtre compte Country Manager */}
      {showCmForm && (
        <Modal titre="Nouveau Country Manager" sousTitre="Sommet de la hiérarchie de l'agence — il créera ensuite lui-même ses Managers." onClose={fermerCm}>
          <div>
            <Label>Agence *</Label>
            <select value={cmForm.agence_id} onChange={e => setCmForm(f => ({ ...f, agence_id: e.target.value }))} className={champ}>
              <option value="">Sélectionner une agence...</option>
              {agences.map(a => <option key={a.id} value={a.id}>{a.nom}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Prénom *</Label>
              <input value={cmForm.prenom} onChange={e => setCmForm(f => ({ ...f, prenom: e.target.value }))} className={champ} />
            </div>
            <div>
              <Label>Nom *</Label>
              <input value={cmForm.nom} onChange={e => setCmForm(f => ({ ...f, nom: e.target.value }))} className={champ} />
            </div>
          </div>
          <div>
            <Label>Téléphone</Label>
            <input value={cmForm.telephone} onChange={e => setCmForm(f => ({ ...f, telephone: e.target.value }))}
              className={champ} placeholder="00223XXXXXXXX" />
          </div>
          <div>
            <Label>Email *</Label>
            <input type="email" value={cmForm.email} onChange={e => setCmForm(f => ({ ...f, email: e.target.value }))}
              className={champ} placeholder="email@exemple.com" />
          </div>
          <div>
            <Label>Mot de passe *</Label>
            <input type="password" value={cmForm.password} onChange={e => setCmForm(f => ({ ...f, password: e.target.value }))}
              className={champ} placeholder="Min. 6 caractères" />
          </div>
          <div className="flex gap-3 pt-1">
            <button onClick={fermerCm} className="flex-1 bg-[#EEF1F4] text-[#5B6B85] font-semibold py-3 rounded-xl text-sm">Annuler</button>
            <button onClick={handleCreateCountryManagerAccount} disabled={savingCm}
              className="flex-1 bg-[#087F5B] text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-60">
              {savingCm ? 'Création...' : 'Créer le compte'}
            </button>
          </div>
        </Modal>
      )}

      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-5 flex flex-col gap-6 pb-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-[22px] font-extrabold text-[#172B4D]">{salut}</h1>
            <p className="text-sm text-[#5B6B85]"><span className="capitalize">{dateDuJour}</span> · {session.user.email}</p>
          </div>
          {/* Onglets */}
          <div className="bg-white border border-[#E1E7EC] rounded-xl p-1 flex w-full sm:w-auto">
            {TABS.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`flex-1 sm:flex-none px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  ongletActif === t.id ? 'bg-[#087F5B] text-white' : 'text-[#5B6B85] hover:text-[#172B4D]'
                }`}>
                <i className={`ti ${t.icon} text-base`}></i>{t.label}
                {t.badge > 0 && (
                  <span className={`text-[10px] font-bold px-1.5 rounded-full ${ongletActif === t.id ? 'bg-white text-[#087F5B]' : 'bg-[#DC2626] text-white'}`}>{t.badge}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* VUE GLOBALE */}
        {ongletActif === 'overview' && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Kpi label="Agences" value={stats.agences} icon="ti-building" tone="bg-[#EAF6F1] text-[#087F5B]"
                sub={agencesAlerte.length > 0 ? `${agencesAlerte.length} à renouveler` : 'Toutes à jour'} />
              <Kpi label="Délégués" value={stats.delegates} icon="ti-users" tone="bg-[#EDF3FE] text-[#2563EB]" sub="Toutes agences" />
              <Kpi label="Visites" value={stats.visites} icon="ti-map-pin-check" tone="bg-[#FEF6E7] text-[#B45309]" sub="Depuis le début" />
              <Kpi label="Aujourd'hui" value={stats.visitesToday} icon="ti-calendar-event" tone="bg-[#F3EEFF] text-[#7C3AED]" sub="Visites du jour" />
            </div>

            {demandes.length > 0 && (
              <div className="bg-white rounded-2xl border border-[#E1E7EC] border-l-4 border-l-[#DC2626] p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <p className="text-[15px] font-bold text-[#172B4D] flex items-center gap-2"><i className="ti ti-key text-[#DC2626]"></i>Demandes de nouveau mot de passe</p>
                  <span className="text-xs font-extrabold text-[#DC2626] bg-[#FDEDED] px-2.5 py-1 rounded-full">{demandes.length}</span>
                </div>
                <div className="flex flex-col gap-2">
                  {demandes.map(d => (
                    <div key={d.id} className="border border-[#E1E7EC] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-[#172B4D] text-sm truncate">{d.email}</p>
                        <p className="text-xs text-[#5B6B85]">Demandé le {new Date(d.created_at).toLocaleDateString('fr-FR')}</p>
                      </div>
                      <div className="flex gap-2">
                        <input type="text" placeholder="Nouveau mot de passe"
                          value={resetting === d.id ? newPassword : ''}
                          onChange={e => { setResetting(d.id); setNewPassword(e.target.value) }}
                          className="flex-1 sm:w-48 p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm focus:outline-none focus:border-[#087F5B]" />
                        <button onClick={() => handleReset(d)}
                          className="bg-[#087F5B] text-white px-3 rounded-xl text-sm font-semibold flex items-center gap-1">
                          <i className="ti ti-check"></i><span className="hidden sm:inline">Valider</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <Titre>Actions</Titre>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
                <Action icon="ti-building-plus" label="Gérer les agences" info="Créer, prolonger, désactiver" tone="bg-[#EAF6F1] text-[#087F5B]" onClick={() => setPage('agences')} />
                <Action icon="ti-user-star" label="Country Manager" info="Créer le responsable d'une agence" tone="bg-[#EDF3FE] text-[#2563EB]" onClick={() => setShowCmForm(true)} />
                <Action icon="ti-flask" label="Compte laboratoire" info="Accès client en lecture" tone="bg-[#FEF6E7] text-[#B45309]" onClick={() => setShowLaboForm(true)} />
                <Action icon="ti-folder-up" label="Fichiers stats" info="Déposer pour une agence" tone="bg-[#F3EEFF] text-[#7C3AED]" onClick={() => setPage('fichiers')} />
                <Action icon="ti-building-store" label="Référentiels ventes" info="Pharmacies par ville, catalogues" tone="bg-[#FDEDED] text-[#DC2626]" onClick={() => setPage('referentiels')} />
              </div>
            </div>
          </>
        )}

        {/* AGENCES */}
        {ongletActif === 'agences' && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <Titre>{agences.length} agence{agences.length > 1 ? 's' : ''}</Titre>
              <button onClick={() => setPage('agences')} className="text-sm font-bold text-[#087F5B] flex items-center gap-1 -mt-3">
                Gérer <i className="ti ti-arrow-right"></i>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {agences.map(a => {
                const exp = getExpirationInfo(a)
                const couleur = exp?.estExpire ? '#DC2626' : exp?.joursRestants <= 5 ? '#B45309' : '#087F5B'
                return (
                  <div key={a.id} className="bg-white rounded-2xl border border-[#E1E7EC] p-4">
                    <div className="flex items-start gap-3">
                      <span className="w-10 h-10 rounded-xl bg-[#F0F2F5] text-[#5B6B85] flex items-center justify-center text-xl flex-shrink-0">
                        <i className="ti ti-building"></i>
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-[#172B4D] truncate">{a.nom}</p>
                        {a.pays && <p className="text-xs text-[#5B6B85] flex items-center gap-1"><i className="ti ti-map-pin"></i>{a.pays}</p>}
                        {a.email && <p className="text-xs text-[#5B6B85] flex items-center gap-1 truncate"><i className="ti ti-mail"></i>{a.email}</p>}
                      </div>
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full flex-shrink-0 ${
                        a.essai_actif ? 'bg-[#FEF3E2] text-[#B45309]' : 'bg-[#E7F5EF] text-[#087F5B]'
                      }`}>
                        {a.essai_actif ? 'Essai' : 'Actif'}
                      </span>
                    </div>
                    {exp && (
                      <p className="text-xs font-semibold mt-3 pt-3 border-t border-[#F0F2F5] flex items-center gap-1.5" style={{ color: couleur }}>
                        <i className={`ti ${exp.estExpire ? 'ti-alert-circle' : 'ti-calendar-time'}`}></i>
                        {exp.estExpire
                          ? `Expiré le ${exp.expiration.toLocaleDateString('fr-FR')}`
                          : `Expire dans ${exp.joursRestants} jour(s) — le ${exp.expiration.toLocaleDateString('fr-FR')}`}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ACTIVITÉ */}
        {ongletActif === 'activite' && (
          <div>
            <Titre>10 dernières visites — toutes agences</Titre>
            {recentVisites.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E1E7EC] p-8 text-center">
                <p className="text-[#5B6B85] text-sm">Aucune visite récente</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-[#E1E7EC] divide-y divide-[#F0F2F5] overflow-hidden">
                {recentVisites.map(v => (
                  <div key={v.id} className="p-4 flex items-start gap-3">
                    <span className={`w-2 h-2 rounded-full mt-2 flex-shrink-0 ${
                      v.confidence_status === 'suspicious' ? 'bg-[#DC2626]' : v.confidence_status === 'validated' ? 'bg-[#15803D]' : 'bg-[#F59E0B]'
                    }`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[#172B4D] text-sm truncate">{v.nom_contact || '—'}</p>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${
                          v.statut === 'Réalisée' ? 'bg-[#E7F5EF] text-[#087F5B]' : 'bg-[#FDE8E8] text-[#DC2626]'
                        }`}>{v.statut}</span>
                      </div>
                      <p className="text-xs text-[#5B6B85] mt-0.5 flex flex-wrap gap-x-3">
                        <span className="flex items-center gap-1"><i className="ti ti-user"></i>{v.delegates?.prenom} {v.delegates?.nom}</span>
                        <span className="flex items-center gap-1"><i className="ti ti-building"></i>{v.agences?.nom}</span>
                        <span>{v.created_at ? new Date(v.created_at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</span>
                      </p>
                    </div>
                    {v.confidence_score !== null && v.confidence_score !== undefined && (
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex-shrink-0 ${
                        v.confidence_status === 'validated' ? 'bg-[#E9F9EE] text-[#15803D]' :
                        v.confidence_status === 'suspicious' ? 'bg-[#FDE8E8] text-[#DC2626]' :
                        'bg-[#FEF3E2] text-[#B45309]'
                      }`}>{v.confidence_score} pts</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// Fenêtre : plein bas d'écran sur téléphone, centrée sur ordinateur
function Modal({ titre, sousTitre, onClose, children }) {
  // Définie hors du composant : sinon chaque frappe recrée la fenêtre et le champ perd le focus
  return (
    <div className="fixed inset-0 bg-[#172B4D]/60 flex items-end sm:items-center justify-center z-50 sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md shadow-2xl max-h-[92vh] flex flex-col">
        <div className="px-5 pt-5 pb-4 border-b border-[#F0F2F5] flex items-start justify-between gap-3">
          <div>
            <h2 className="font-bold text-[#172B4D] text-lg">{titre}</h2>
            {sousTitre && <p className="text-xs text-[#5B6B85] mt-0.5">{sousTitre}</p>}
          </div>
          <button onClick={onClose} aria-label="Fermer" className="w-9 h-9 rounded-xl bg-[#F4F7F9] text-[#5B6B85] flex items-center justify-center text-lg flex-shrink-0">
            <i className="ti ti-x"></i>
          </button>
        </div>
        <div className="px-5 py-4 overflow-y-auto flex flex-col gap-4">{children}</div>
      </div>
    </div>
  )
}