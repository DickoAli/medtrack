import { useState, useEffect, useRef } from 'react'
import { supabase } from '../supabase'
import Carte from './Carte'
import Statistiques from './Statistiques'
import StatistiquesAvancees from './StatistiquesAvancees'
import Rapports from './Rapports'
import GestionDelegues from './GestionDelegues'
import GestionProduits from './GestionProduits'
import GestionLabos from './GestionLabos'
import GestionComptes from './GestionComptes'
import Extranet from './Extranet'
import Fichiers from './Fichiers'
import GestionTerritoires from './GestionTerritoires'
import GestionEtablissements from './GestionEtablissements'
import GestionProfessionnels from './GestionProfessionnels'
import GestionCampagnes from './GestionCampagnes'
import GestionPortefeuille from './GestionPortefeuille'
import PlanificationVisites from './PlanificationVisites'
import GestionContenu from './GestionContenu'
import VentesGrossistes from './VentesGrossistes'
import RapportCoaching from './RapportCoaching'
import GestionObjectifs from './GestionObjectifs'
import Notifications from './Notifications'
import CorrelationVentes from './CorrelationVentes'
import JournalAudit from './JournalAudit'
import GestionAppareils from './GestionAppareils'
import RechercheGlobale from './RechercheGlobale'
import GestionMarques from './GestionMarques'
import ExportPDF from './ExportPDF'
import Onboarding from './Onboarding'

// Les icônes (classes "ti ti-...") viennent du paquet @tabler/icons-webfont,
// importé une fois pour toute l'application dans src/main.jsx.

const C = {
  bg: '#F4F7F9', surface: '#FFFFFF', primary: '#087F5B', primaryTint: '#EAF6F1',
  text: '#172B4D', textSecondary: '#5B6B85', border: '#E1E7EC',
  success: '#15803D', successTint: '#F0FDF4', warning: '#F59E0B', warningTint: '#FEF6E7',
  danger: '#DC2626', dangerTint: '#FDEDED', info: '#2563EB', infoTint: '#EDF3FE', neutralTint: '#F0F2F5',
}
const BOTTOM_NAV_HEIGHT = 68
const SIDEBAR_WIDTH = 240

// Couleur de chaque famille de tuiles (pastille derrière l'icône)
const TONES = {
  terrain: { bg: '#EAF6F1', fg: '#087F5B' },
  equipe: { bg: '#EDF3FE', fg: '#2563EB' },
  business: { bg: '#FEF6E7', fg: '#B45309' },
  analyse: { bg: '#F3EEFF', fg: '#7C3AED' },
  admin: { bg: '#F0F2F5', fg: '#5B6B85' },
}

// Téléphone et tablette : barre de navigation en bas.
// Ordinateur (≥ 1100 px) : menu latéral à gauche, plus de barre en bas.
const RESPONSIVE_CSS = `
  .mt-shell, .mt-shell *, .mt-shell *::before, .mt-shell *::after { box-sizing: border-box; }
  .mt-shell { --mt-max: 720px; --mt-body: 14px; --mt-h1: 18px; --mt-h2: 16px; --mt-label: 13px; --mt-kpi: 26px; --mt-micro: 12px; }
  @media (min-width: 768px) {
    .mt-shell { --mt-max: 900px; --mt-body: 15px; --mt-h1: 20px; --mt-h2: 17px; --mt-label: 14px; --mt-kpi: 30px; --mt-micro: 12px; }
  }
  @media (min-width: 1100px) {
    .mt-shell { --mt-max: 1180px; --mt-body: 15px; --mt-h1: 22px; --mt-h2: 17px; --mt-label: 14px; --mt-kpi: 32px; --mt-micro: 12px; }
  }
  .mt-container { max-width: var(--mt-max); margin: 0 auto; width: 100%; }

  .mt-kpis { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; }
  .mt-alerts { display: grid; grid-template-columns: 1fr; gap: 12px; }
  .mt-tiles { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; }
  .mt-perf { display: grid; grid-template-columns: 1fr; gap: 12px; }
  @media (min-width: 768px) {
    .mt-kpis { grid-template-columns: repeat(4, minmax(0,1fr)); }
    .mt-tiles { grid-template-columns: repeat(3, minmax(0,1fr)); }
    .mt-perf { grid-template-columns: repeat(2, minmax(0,1fr)); }
  }
  @media (min-width: 1100px) {
    .mt-alerts { grid-template-columns: repeat(2, minmax(0,1fr)); }
    .mt-tiles { grid-template-columns: repeat(4, minmax(0,1fr)); }
  }
  .mt-span-all { grid-column: 1 / -1; }

  .mt-card { background: #fff; border: 1px solid ${C.border}; border-radius: 14px; padding: 18px; }

  .mt-tile { background: #fff; border: 1px solid ${C.border}; border-radius: 14px; padding: 14px; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; color: ${C.text}; cursor: pointer; text-align: left; font-family: inherit; transition: border-color .15s, box-shadow .15s, transform .1s; }
  .mt-tile:hover { border-color: ${C.primary}; box-shadow: 0 4px 14px rgba(23,43,77,0.07); transform: translateY(-1px); }
  .mt-tile-ic { width: 40px; height: 40px; border-radius: 11px; display: flex; align-items: center; justify-content: center; font-size: 21px; flex-shrink: 0; }
  .mt-tile-label { display: block; font-size: var(--mt-body); font-weight: 700; line-height: 1.25; }
  .mt-tile-info { display: block; font-size: var(--mt-micro); color: ${C.textSecondary}; margin-top: 3px; font-weight: 500; }
  @media (min-width: 768px) {
    .mt-tile { flex-direction: row; align-items: center; gap: 12px; padding: 16px; }
  }

  .mt-iconbtn { background: transparent; border: none; color: #D7DEEA; width: 40px; height: 40px; border-radius: 10px; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 21px; }
  .mt-iconbtn:hover { background: rgba(255,255,255,0.08); }
  .mt-link { background: none; border: none; padding: 0; text-align: left; color: ${C.primary}; font-weight: 700; cursor: pointer; font-size: var(--mt-label); font-family: inherit; }
  .mt-btn-light { background: #fff; border: 1px solid ${C.border}; color: ${C.text}; padding: 9px 14px; border-radius: 10px; cursor: pointer; display: flex; align-items: center; gap: 7px; font-size: var(--mt-label); font-weight: 700; font-family: inherit; }
  .mt-btn-light:hover { border-color: ${C.primary}; }

  .mt-chip { display: inline-flex; align-items: center; gap: 6px; background: ${C.neutralTint}; color: ${C.text}; border-radius: 20px; padding: 4px 10px 4px 4px; font-size: var(--mt-label); font-weight: 500; }
  .mt-chip-av { width: 22px; height: 22px; border-radius: 11px; background: #fff; color: ${C.textSecondary}; font-size: 10px; font-weight: 800; display: flex; align-items: center; justify-content: center; }

  .mt-sidebar { display: none; }
  .mt-pad-nav { padding-bottom: ${BOTTOM_NAV_HEIGHT + 20}px; }
  .mt-desktop-only { display: none !important; }
  @media (min-width: 1100px) {
    .mt-sidebar { display: flex; flex-direction: column; position: fixed; top: 0; bottom: 0; left: 0; width: ${SIDEBAR_WIDTH}px; background: ${C.text}; z-index: 45; padding: 20px 14px; overflow-y: auto; }
    .mt-main { margin-left: ${SIDEBAR_WIDTH}px; }
    .mt-bottomnav { display: none !important; }
    .mt-pad-nav { padding-bottom: 28px; }
    .mt-mobile-only { display: none !important; }
    .mt-desktop-only { display: flex !important; }
  }
  .mt-side-item { width: 100%; display: flex; align-items: center; gap: 11px; padding: 10px 12px; border-radius: 10px; background: transparent; border: none; color: #B7C2D6; font-size: 14px; font-weight: 600; cursor: pointer; text-align: left; position: relative; font-family: inherit; }
  .mt-side-item:hover { background: rgba(255,255,255,0.06); color: #fff; }
  .mt-side-item.active { background: ${C.primary}; color: #fff; }
  .mt-side-item i { font-size: 19px; }
`

// Tuile de navigation : icône colorée + titre + information utile
function Tile({ navigate, id, icon, label, info, tone = TONES.admin }) {
  return (
    <button onClick={() => navigate(id)} className="mt-tile">
      <span className="mt-tile-ic" style={{ background: tone.bg, color: tone.fg }}>
        <i className={`ti ${icon}`}></i>
      </span>
      <span style={{ minWidth: 0 }}>
        <span className="mt-tile-label">{label}</span>
        {info && <span className="mt-tile-info">{info}</span>}
      </span>
    </button>
  )
}

function ConfigurationScreen({ navigate, onBack }) {
  const sectionTitle = { fontSize: 'var(--mt-micro)', fontWeight: 800, color: C.textSecondary, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }
  const Btn = (props) => <Tile navigate={navigate} {...props} />
  return (
    <div className="mt-shell" style={{ minHeight: '100vh', background: C.bg }}>
      <div style={{ background: C.text, padding: '18px 20px', display: 'flex', justifyContent: 'center' }}>
        <div className="mt-container" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={onBack} className="mt-iconbtn" aria-label="Retour">
            <i className="ti ti-arrow-left"></i>
          </button>
          <div>
            <h1 style={{ color: '#fff', fontSize: 'var(--mt-h1)', fontWeight: 700, margin: 0 }}>Configuration</h1>
            <p style={{ color: '#B7C2D6', fontSize: 'var(--mt-micro)', fontWeight: 700, margin: 0, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Paramétrage de l'agence
            </p>
          </div>
        </div>
      </div>

      <div className="mt-container" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 26 }}>
        <div>
          <p style={sectionTitle}>Ciblage & structure</p>
          <div className="mt-tiles">
            <Btn id="labos" icon="ti-flask" label="Laboratoires" info="Clients de l'agence" tone={TONES.terrain} />
            <Btn id="marques" icon="ti-tag" label="Marques" info="Gammes par laboratoire" tone={TONES.terrain} />
            <Btn id="professionnels" icon="ti-stethoscope" label="Professionnels" info="Médecins, pharmaciens…" tone={TONES.terrain} />
            <Btn id="etablissements" icon="ti-building-hospital" label="Établissements" info="Cliniques, officines" tone={TONES.terrain} />
            <Btn id="territoires" icon="ti-map-pin" label="Territoires" info="Secteurs des délégués" tone={TONES.terrain} />
          </div>
        </div>
        <div>
          <p style={sectionTitle}>Accès externes</p>
          <div className="mt-tiles">
            <Btn id="extranet" icon="ti-world" label="Extranet" info="Accès des laboratoires" tone={TONES.equipe} />
          </div>
        </div>
        <div>
          <p style={sectionTitle}>Administration</p>
          <div className="mt-tiles">
            <Btn id="comptes" icon="ti-lock" label="Comptes" info="Accès et mots de passe" tone={TONES.admin} />
            <Btn id="appareils" icon="ti-device-tablet" label="Appareils" info="Téléphones autorisés" tone={TONES.admin} />
            <Btn id="audit" icon="ti-history" label="Journal" info="Qui a fait quoi" tone={TONES.admin} />
            <Btn id="onboarding" icon="ti-rocket" label="Guide de configuration" info="Mise en route pas à pas" tone={TONES.admin} />
          </div>
        </div>
      </div>
    </div>
  )
}

const NAV_ITEMS = [
  { id: 'dashboard', icon: 'ti-home', label: 'Accueil' },
  { id: 'carte', icon: 'ti-map-2', label: 'Carte' },
  { id: 'planification', icon: 'ti-calendar', label: 'Planning' },
  { id: 'recherche', icon: 'ti-search', label: 'Recherche' },
  { id: 'notifications', icon: 'ti-bell', label: 'Alertes', badge: true },
]

const SIDE_EXTRA = [
  { id: 'rapports', icon: 'ti-file-text', label: 'Visites & comptes rendus' },
  { id: 'delegues', icon: 'ti-users', label: 'Délégués' },
  { id: 'statistiques', icon: 'ti-chart-bar', label: 'Statistiques' },
  { id: 'configuration', icon: 'ti-settings', label: 'Configuration' },
]

function Badge({ n, style }) {
  if (!n) return null
  return (
    <span style={{ background: C.danger, color: '#fff', fontSize: 10, fontWeight: 800, minWidth: 17, height: 17, padding: '0 4px', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', ...style }}>
      {n > 9 ? '9+' : n}
    </span>
  )
}

// Menu latéral (ordinateur uniquement)
function Sidebar({ current, navigate, unreadCount, agence, userName }) {
  const Item = ({ item }) => (
    <button onClick={() => navigate(item.id)} className={`mt-side-item ${current === item.id ? 'active' : ''}`}>
      <i className={`ti ${item.icon}`}></i>
      <span style={{ flex: 1 }}>{item.label}</span>
      {item.badge && <Badge n={unreadCount} />}
    </button>
  )
  return (
    <aside className="mt-sidebar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 10px 22px' }}>
        <span style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(95,217,174,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <i className="ti ti-medical-cross" style={{ color: '#5FD9AE', fontSize: 21 }}></i>
        </span>
        <div style={{ minWidth: 0 }}>
          <p style={{ color: '#fff', fontSize: 17, fontWeight: 800, margin: 0 }}>MedTrack</p>
          <p style={{ color: '#8FA0BC', fontSize: 11, fontWeight: 700, margin: 0, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {agence?.nom || 'Mon agence'}
          </p>
        </div>
      </div>

      <nav style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {NAV_ITEMS.map(item => <Item key={item.id} item={item} />)}
      </nav>
      <p style={{ color: '#6F82A3', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', padding: '22px 12px 8px', margin: 0 }}>Gestion</p>
      <nav style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {SIDE_EXTRA.map(item => <Item key={item.id} item={item} />)}
      </nav>

      <div style={{ marginTop: 'auto', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 34, height: 34, borderRadius: 17, background: C.primary, color: '#fff', fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {(userName || 'M').split(' ').map(s => s[0]).join('').slice(0, 2).toUpperCase()}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ color: '#fff', fontSize: 13, fontWeight: 700, margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{userName || 'Manager'}</p>
          <p style={{ color: '#8FA0BC', fontSize: 11, margin: 0 }}>Manager</p>
        </div>
        <button onClick={() => supabase.auth.signOut()} className="mt-iconbtn" title="Se déconnecter" aria-label="Se déconnecter" style={{ width: 34, height: 34, fontSize: 18, color: '#8FA0BC' }}>
          <i className="ti ti-logout"></i>
        </button>
      </div>
    </aside>
  )
}

// Barre du bas (téléphone et tablette uniquement)
function BottomNav({ current, navigate, unreadCount }) {
  return (
    <div className="mt-bottomnav" style={{
      position: 'fixed', bottom: 0, left: 0, right: 0, height: BOTTOM_NAV_HEIGHT,
      background: '#fff', borderTop: `1px solid ${C.border}`, zIndex: 40,
      boxShadow: '0 -3px 12px rgba(23,43,77,0.06)', display: 'flex', justifyContent: 'center',
      paddingBottom: 'env(safe-area-inset-bottom)'
    }}>
      <div className="mt-container" style={{ display: 'flex', height: '100%' }}>
        {NAV_ITEMS.map(item => {
          const active = current === item.id
          return (
            <button key={item.id} onClick={() => navigate(item.id)}
              style={{
                flex: 1, background: 'transparent', border: 'none', display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 4, cursor: 'pointer', position: 'relative',
                padding: '8px 4px', fontFamily: 'inherit'
              }}>
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: 48, height: 30,
                background: active ? C.primaryTint : 'transparent', borderRadius: 16, transition: 'all .15s'
              }}>
                <i className={`ti ${item.icon}`} style={{ fontSize: 22, color: active ? C.primary : C.textSecondary }}></i>
              </div>
              <span style={{ fontSize: 11, fontWeight: active ? 800 : 600, color: active ? C.primary : C.textSecondary }}>
                {item.label}
              </span>
              {item.badge && <Badge n={unreadCount} style={{ position: 'absolute', top: 5, left: '54%' }} />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function Dashboard({ session, profile, agence }) {
  const [delegates, setDelegates] = useState([])
  const [visites, setVisites] = useState([])
  const [campagnes, setCampagnes] = useState([])
  const [portfolios, setPortfolios] = useState([])
  const [plans, setPlans] = useState([])
  const [objectifs, setObjectifs] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)

  // ===== Pile de navigation — le vrai fix du bouton retour =====
  const [pageStack, setPageStack] = useState(['dashboard'])
  const page = pageStack[pageStack.length - 1]
  const scrollPosRef = useRef(0)

  // navigate() empile une nouvelle page (retour = revient exactement d'où on vient)
  const navigate = (pageId) => {
    if (page === 'dashboard') scrollPosRef.current = window.scrollY
    setPageStack(stack => [...stack, pageId])
  }
  // navigateRoot() — utilisé par la nav du bas et le menu latéral : réinitialise la pile
  const navigateRoot = (pageId) => {
    if (page === 'dashboard') scrollPosRef.current = window.scrollY
    setPageStack(pageId === 'dashboard' ? ['dashboard'] : ['dashboard', pageId])
  }
  // goBack() dépile — revient exactement à la page précédente
  const goBack = () => {
    setPageStack(stack => stack.length > 1 ? stack.slice(0, -1) : stack)
  }

  useEffect(() => {
    if (page === 'dashboard') {
      requestAnimationFrame(() => window.scrollTo(0, scrollPosRef.current))
    } else {
      window.scrollTo(0, 0)
    }
  }, [page])

  useEffect(() => {
    fetchData()
    const channel = supabase
      .channel('dashboard-changes')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'visites',
        filter: `agence_id=eq.${profile.agence_id}`
      }, () => { fetchData() })
      .subscribe()
    const interval = setInterval(fetchData, 30000)
    return () => { clearInterval(interval); supabase.removeChannel(channel) }
  }, [])

  useEffect(() => {
    const fetchUnread = async () => {
      const { count } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('agence_id', profile.agence_id)
        .eq('is_read', false)
      setUnreadCount(count || 0)
    }
    fetchUnread()
    const interval = setInterval(fetchUnread, 30000)
    return () => clearInterval(interval)
  }, [])

  const fetchData = async () => {
    setRefreshing(true)
    const currentMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
    const [
      { data: delegatesData }, { data: visitesData }, { data: campagnesData },
      { data: portfoliosData }, { data: plansData }, { data: objectifsData }
    ] = await Promise.all([
      supabase.from('delegates').select('*').eq('agence_id', profile.agence_id),
      supabase.from('visites').select('*, delegates(*)').eq('agence_id', profile.agence_id).order('created_at', { ascending: false }),
      supabase.from('campaigns').select('*, laboratoires(nom)').eq('agence_id', profile.agence_id).eq('statut', 'active'),
      supabase.from('delegate_portfolios').select('*').eq('agence_id', profile.agence_id).eq('is_active', true),
      supabase.from('visit_plans').select('*').eq('agence_id', profile.agence_id).in('statut', ['pending', 'confirmed']),
      supabase.from('objectifs').select('*').eq('agence_id', profile.agence_id).eq('mois', currentMonth)
    ])
    setDelegates(delegatesData || [])
    setVisites(visitesData || [])
    setCampagnes(campagnesData || [])
    setPortfolios(portfoliosData || [])
    setPlans(plansData || [])
    setObjectifs(objectifsData || [])
    setLoading(false)
    setRefreshing(false)
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', background: C.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <p style={{ color: C.primary, fontWeight: 600, fontSize: 15 }}>Chargement...</p>
    </div>
  )

  const childPages = {
    carte: <Carte profile={profile} onBack={goBack} />,
    statistiques: <Statistiques profile={profile} onBack={goBack} />,
    rapports: <Rapports profile={profile} onBack={goBack} />,
    'stats-avancees': <StatistiquesAvancees profile={profile} onBack={goBack} />,
    delegues: <GestionDelegues profile={profile} onBack={() => { goBack(); fetchData() }} />,
    produits: <GestionProduits profile={profile} onBack={goBack} />,
    labos: <GestionLabos profile={profile} onBack={goBack} />,
    comptes: <GestionComptes profile={profile} onBack={goBack} />,
    extranet: <Extranet profile={profile} onBack={goBack} />,
    fichiers: <Fichiers profile={profile} onBack={goBack} />,
    territoires: <GestionTerritoires profile={profile} onBack={goBack} />,
    etablissements: <GestionEtablissements profile={profile} onBack={goBack} />,
    professionnels: <GestionProfessionnels profile={profile} onBack={goBack} />,
    campagnes: <GestionCampagnes profile={profile} onBack={goBack} />,
    portefeuille: <GestionPortefeuille profile={profile} onBack={goBack} />,
    planification: <PlanificationVisites profile={profile} onBack={goBack} />,
    contenu: <GestionContenu profile={profile} onBack={goBack} />,
    ventes: <VentesGrossistes profile={profile} onBack={goBack} />,
    coaching: <RapportCoaching profile={profile} onBack={goBack} />,
    objectifs: <GestionObjectifs profile={profile} onBack={goBack} />,
    notifications: <Notifications profile={profile} onBack={goBack} />,
    correlation: <CorrelationVentes profile={profile} onBack={goBack} />,
    audit: <JournalAudit profile={profile} onBack={goBack} />,
    appareils: <GestionAppareils profile={profile} onBack={goBack} />,
    recherche: <RechercheGlobale profile={profile} onBack={goBack} />,
    marques: <GestionMarques profile={profile} onBack={goBack} />,
    pdf: <ExportPDF profile={profile} agence={agence} onBack={goBack} />,
    onboarding: <Onboarding profile={profile} agence={agence} onBack={goBack} onComplete={goBack} />,
    configuration: <ConfigurationScreen navigate={navigate} onBack={goBack} />,
  }

  const todayStr = new Date().toISOString().slice(0, 10)
  const todayVisites = visites.filter(v => v.created_at?.slice(0, 10) === todayStr)
  const todayRealisees = todayVisites.filter(v => v.statut === 'Réalisée')
  const todayPlanifiees = plans.filter(p => p.planned_date === todayStr).length
  const todayTotal = Math.max(todayPlanifiees, todayVisites.length)
  const todayTaux = todayTotal > 0 ? Math.round((todayRealisees.length / todayTotal) * 100) : 0

  const totalCibles = portfolios.length
  const ciblesVisitees = new Set(visites.filter(v => v.healthcare_professional_id).map(v => v.healthcare_professional_id)).size
  const couverture = totalCibles > 0 ? Math.round((ciblesVisitees / totalCibles) * 100) : 0

  const objTotal = objectifs.reduce((s, o) => s + (o.objectif_visites || 0), 0)
  const objRealise = objectifs.reduce((s, o) => {
    const dvs = visites.filter(v => v.delegate_id === o.delegate_id && v.statut === 'Réalisée' && v.created_at?.slice(0, 7) === o.mois)
    return s + dvs.length
  }, 0)
  const objPct = objTotal > 0 ? Math.round((objRealise / objTotal) * 100) : null

  const aControler = visites.filter(v => v.confidence_status === 'to_check' || v.confidence_status === 'suspicious')
  const joursRestants = agence?.date_expiration
    ? Math.ceil((new Date(agence.date_expiration) - new Date()) / (1000 * 60 * 60 * 24))
    : null

  const activeDelegates = delegates.filter(d => (d.statut || 'actif') === 'actif')
  const delegatesWithoutVisit = activeDelegates.filter(d => !todayVisites.some(v => v.delegate_id === d.id))

  const daysLeftInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - new Date().getDate()
  const objectifsEnRetard = objectifs.map(o => {
    const d = delegates.find(x => x.id === o.delegate_id)
    const dvs = visites.filter(v => v.delegate_id === o.delegate_id && v.statut === 'Réalisée' && v.created_at?.slice(0, 7) === o.mois)
    const pct = o.objectif_visites > 0 ? Math.round((dvs.length / o.objectif_visites) * 100) : 100
    return { delegate: d, pct, done: dvs.length, target: o.objectif_visites }
  }).filter(o => o.delegate && o.pct < 50).sort((a, b) => a.pct - b.pct).slice(0, 3)

  const hasUrgentItems = delegatesWithoutVisit.length > 0 || aControler.length > 0 || objectifsEnRetard.length > 0
  // Une seule alerte : elle prend toute la largeur (plus de grand vide à droite)
  const nbAlertes = [delegatesWithoutVisit.length > 0, aControler.length > 0, objectifsEnRetard.length > 0].filter(Boolean).length

  const perfDelegates = delegates.map(d => {
    const dvs = visites.filter(v => v.delegate_id === d.id && v.statut === 'Réalisée')
    return { ...d, count: dvs.length }
  }).sort((a, b) => b.count - a.count).slice(0, 5)
  const maxPerf = Math.max(...perfDelegates.map(d => d.count), 1)

  const perfCampagnes = campagnes.map(c => {
    const cvs = visites.filter(v => v.campaign_id === c.id && v.statut === 'Réalisée')
    const pct = c.visits_objective > 0 ? Math.min(Math.round((cvs.length / c.visits_objective) * 100), 100) : null
    return { ...c, count: cvs.length, pct }
  }).slice(0, 4)

  const plansAVenir = plans.filter(p => p.planned_date >= todayStr).length

  const userName = [profile.managers?.prenom || profile.prenom, profile.managers?.nom || profile.nom].filter(Boolean).join(' ')
  const prenom = profile.managers?.prenom || profile.prenom || ''
  const heure = new Date().getHours()
  const salut = heure < 18 ? 'Bonjour' : 'Bonsoir'
  const dateDuJour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

  const sectionTitleStyle = { fontSize: 'var(--mt-micro)', fontWeight: 800, color: C.textSecondary, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }
  const T = (props) => <Tile navigate={navigate} {...props} />

  // Couleur selon le niveau atteint
  const niveau = (pct) => pct >= 80 ? C.success : pct >= 50 ? C.warning : C.danger

  const Progress = ({ pct, color }) => (
    <div style={{ background: C.neutralTint, borderRadius: 6, height: 6, marginTop: 10, overflow: 'hidden' }}>
      <div style={{ width: `${Math.min(pct, 100)}%`, background: color, height: 6, borderRadius: 6, transition: 'width .4s' }} />
    </div>
  )

  const KpiCard = ({ label, value, sub, subColor, icon, tone, action, progress }) => (
    <div className="mt-card" style={{ padding: 16, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <p style={{ fontSize: 'var(--mt-label)', color: C.textSecondary, fontWeight: 600, margin: 0 }}>{label}</p>
        <span style={{ width: 32, height: 32, borderRadius: 9, background: tone.bg, color: tone.fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, flexShrink: 0 }}>
          <i className={`ti ${icon}`}></i>
        </span>
      </div>
      <p style={{ fontSize: 'var(--mt-kpi)', fontWeight: 800, color: C.text, margin: '6px 0 0', lineHeight: 1.1 }}>{value}</p>
      {progress}
      <div style={{ marginTop: 'auto', paddingTop: 6 }}>
        {action ? (
          <button className="mt-link" onClick={action.onClick}>{action.label} →</button>
        ) : (
          sub && <p style={{ fontSize: 'var(--mt-label)', color: subColor || C.textSecondary, margin: 0, fontWeight: subColor ? 700 : 400 }}>{sub}</p>
        )}
      </div>
    </div>
  )

  const AlertCard = ({ color, title, count, onOpen, children, wide }) => (
    <div className={`mt-card ${wide ? 'mt-span-all' : ''}`} style={{ borderLeft: `4px solid ${color}` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 }}>
        <p style={{ fontSize: 'var(--mt-h2)', fontWeight: 700, color: C.text, margin: 0 }}>{title}</p>
        {onOpen ? (
          <button onClick={onOpen} style={{ fontSize: 'var(--mt-micro)', fontWeight: 800, color, background: `${color}1A`, padding: '4px 10px', borderRadius: 20, border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>
            {count} →
          </button>
        ) : (
          <span style={{ fontSize: 'var(--mt-micro)', fontWeight: 800, color: '#92400E', background: C.warningTint, padding: '4px 10px', borderRadius: 20 }}>{count}</span>
        )}
      </div>
      {children}
    </div>
  )

  if (childPages[page]) {
    return (
      <div className="mt-shell">
        <style>{RESPONSIVE_CSS}</style>
        <Sidebar current={page} navigate={navigateRoot} unreadCount={unreadCount} agence={agence} userName={userName} />
        <div className="mt-main mt-pad-nav">
          {childPages[page]}
        </div>
        <BottomNav current={page} navigate={navigateRoot} unreadCount={unreadCount} />
      </div>
    )
  }

  return (
    <div className="mt-shell" style={{ minHeight: '100vh', background: C.bg, fontSize: 'var(--mt-body)' }}>
      <style>{RESPONSIVE_CSS}</style>
      <Sidebar current="dashboard" navigate={navigateRoot} unreadCount={unreadCount} agence={agence} userName={userName} />

      <div className="mt-main mt-pad-nav">
        {/* Bandeau compact — téléphone et tablette uniquement (sur ordinateur, le menu latéral le remplace) */}
        <div className="mt-mobile-only" style={{ background: C.text, padding: '12px 16px', display: 'flex', justifyContent: 'center' }}>
          <div className="mt-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <i className="ti ti-medical-cross" style={{ color: '#5FD9AE', fontSize: 22 }}></i>
              <div style={{ minWidth: 0 }}>
                <p style={{ color: '#fff', fontSize: 17, fontWeight: 800, margin: 0 }}>MedTrack</p>
                <p style={{ color: '#B7C2D6', fontSize: 11, fontWeight: 700, margin: 0, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {agence?.nom || 'Tableau de bord'}
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <button onClick={fetchData} disabled={refreshing} className="mt-iconbtn" title="Actualiser" aria-label="Actualiser">
                <i className={`ti ti-refresh ${refreshing ? 'animate-spin' : ''}`}></i>
              </button>
              <button onClick={() => navigate('configuration')} className="mt-iconbtn" title="Configuration" aria-label="Configuration">
                <i className="ti ti-settings"></i>
              </button>
              <button onClick={() => supabase.auth.signOut()} className="mt-iconbtn" title="Se déconnecter" aria-label="Se déconnecter" style={{ color: '#8FA0BC' }}>
                <i className="ti ti-logout"></i>
              </button>
            </div>
          </div>
        </div>

        {joursRestants !== null && joursRestants <= 5 && joursRestants > 0 && (
          <div style={{ background: C.warningTint, borderBottom: `1px solid ${C.warning}`, padding: '10px 20px', display: 'flex', justifyContent: 'center' }}>
            <div className="mt-container" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <i className="ti ti-alert-triangle" style={{ color: '#B45309', fontSize: 16 }}></i>
              <span style={{ color: '#92400E', fontSize: 'var(--mt-label)', fontWeight: 700 }}>Votre accès expire dans {joursRestants} jour(s)</span>
            </div>
          </div>
        )}

        <div className="mt-container" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 28 }}>

          {/* Salutation + actions */}
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <h1 style={{ fontSize: 'var(--mt-h1)', fontWeight: 800, color: C.text, margin: 0 }}>
                {salut}{prenom ? ` ${prenom}` : ''}
              </h1>
              <p style={{ fontSize: 'var(--mt-label)', color: C.textSecondary, margin: '4px 0 0', textTransform: 'capitalize' }}>{dateDuJour}</p>
            </div>
            <div className="mt-desktop-only" style={{ gap: 8 }}>
              <button onClick={fetchData} disabled={refreshing} className="mt-btn-light">
                <i className={`ti ti-refresh ${refreshing ? 'animate-spin' : ''}`} style={{ fontSize: 17 }}></i>
                Actualiser
              </button>
              <button onClick={() => navigate('configuration')} className="mt-btn-light">
                <i className="ti ti-settings" style={{ fontSize: 17 }}></i>
                Configuration
              </button>
            </div>
          </div>

          {/* Chiffres clés */}
          <div>
            <p style={sectionTitleStyle}>Vue d'ensemble</p>
            <div className="mt-kpis">
              <KpiCard label="Visites du jour" icon="ti-map-pin-check" tone={TONES.terrain}
                value={todayTotal > 0 ? `${todayRealisees.length}/${todayTotal}` : todayRealisees.length}
                progress={todayTotal > 0 ? <Progress pct={todayTaux} color={niveau(todayTaux)} /> : null}
                sub={todayTotal > 0 ? `${todayTaux}% réalisées` : null}
                action={todayTotal === 0 ? { label: 'Planifier', onClick: () => navigate('planification') } : null} />
              <KpiCard label="Couverture" icon="ti-target-arrow" tone={TONES.equipe}
                value={`${couverture}%`}
                progress={totalCibles > 0 ? <Progress pct={couverture} color={niveau(couverture)} /> : null}
                sub={totalCibles > 0 ? `${ciblesVisitees}/${totalCibles} cibles visitées` : null}
                action={totalCibles === 0 ? { label: 'Créer le portefeuille', onClick: () => navigate('portefeuille') } : null} />
              <KpiCard label="Objectifs du mois" icon="ti-flag-2" tone={TONES.business}
                value={objPct !== null ? `${objPct}%` : '—'}
                progress={objPct !== null ? <Progress pct={objPct} color={niveau(objPct)} /> : null}
                sub={objPct !== null ? `${objRealise}/${objTotal} visites` : null}
                action={objPct === null ? { label: 'Définir les objectifs', onClick: () => navigate('objectifs') } : null} />
              <KpiCard label="À contrôler" icon="ti-shield-check" tone={aControler.length > 0 ? { bg: C.dangerTint, fg: C.danger } : TONES.terrain}
                value={aControler.length}
                sub={aControler.length > 0 ? 'Visites douteuses' : 'Aucune anomalie'}
                subColor={aControler.length > 0 ? C.danger : C.success}
                action={aControler.length > 0 ? { label: 'Examiner', onClick: () => navigate('stats-avancees') } : null} />
            </div>
          </div>

          {/* Alertes du jour */}
          <div>
            <p style={sectionTitleStyle}>Aujourd'hui</p>
            {!hasUrgentItems ? (
              <div className="mt-card" style={{ background: C.successTint, border: `1px solid ${C.success}33`, display: 'flex', alignItems: 'center', gap: 12 }}>
                <i className="ti ti-circle-check" style={{ color: C.success, fontSize: 24 }}></i>
                <p style={{ fontSize: 'var(--mt-body)', fontWeight: 700, color: '#166534', margin: 0 }}>Rien à signaler — tout est sous contrôle aujourd'hui</p>
              </div>
            ) : (
              <div className="mt-alerts">
                {delegatesWithoutVisit.length > 0 && (
                  <AlertCard color={C.warning} title="Pas encore visité aujourd'hui" count={delegatesWithoutVisit.length} wide={nbAlertes === 1}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {delegatesWithoutVisit.slice(0, 10).map(d => (
                        <span key={d.id} className="mt-chip">
                          <span className="mt-chip-av">{`${d.prenom?.[0] || ''}${d.nom?.[0] || ''}`.toUpperCase()}</span>
                          {d.prenom} {d.nom}
                        </span>
                      ))}
                      {delegatesWithoutVisit.length > 10 && (
                        <span className="mt-chip" style={{ padding: '4px 10px', color: C.textSecondary }}>+{delegatesWithoutVisit.length - 10}</span>
                      )}
                    </div>
                  </AlertCard>
                )}

                {aControler.length > 0 && (
                  <AlertCard color={C.danger} title="Visites à contrôler" count={aControler.length} onOpen={() => navigate('stats-avancees')} wide={nbAlertes === 1}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {aControler.slice(0, 3).map(v => (
                        <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 'var(--mt-label)' }}>
                          <span style={{ color: C.text, fontWeight: 500 }}>{v.delegates?.prenom} {v.delegates?.nom} — {v.nom_contact || '—'}</span>
                          <span style={{ color: v.confidence_status === 'suspicious' ? C.danger : '#B45309', fontWeight: 700, whiteSpace: 'nowrap' }}>{v.confidence_score} pts</span>
                        </div>
                      ))}
                    </div>
                  </AlertCard>
                )}

                {objectifsEnRetard.length > 0 && (
                  <AlertCard color={C.info} title="Objectifs en retard" count={objectifsEnRetard.length} onOpen={() => navigate('objectifs')} wide>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {objectifsEnRetard.map(o => (
                        <div key={o.delegate.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 'var(--mt-label)' }}>
                          <span style={{ color: C.text, fontWeight: 500 }}>{o.delegate.prenom} {o.delegate.nom}</span>
                          <span style={{ color: C.textSecondary }}>{o.done}/{o.target} visites · <b style={{ color: '#B45309' }}>{o.pct}%</b></span>
                        </div>
                      ))}
                    </div>
                    {daysLeftInMonth <= 7 && (
                      <p style={{ fontSize: 'var(--mt-micro)', color: C.textSecondary, marginTop: 10, fontWeight: 600 }}>
                        <i className="ti ti-hourglass" style={{ marginRight: 4 }}></i>{daysLeftInMonth} jour(s) restant(s) ce mois-ci
                      </p>
                    )}
                  </AlertCard>
                )}
              </div>
            )}
          </div>

          {/* Terrain et équipe (Carte et Planning sont déjà dans la navigation) */}
          <div>
            <p style={sectionTitleStyle}>Terrain & équipe</p>
            <div className="mt-tiles">
              <T id="delegues" icon="ti-users" label="Délégués" info={`${activeDelegates.length} actif${activeDelegates.length > 1 ? 's' : ''}`} tone={TONES.equipe} />
              <T id="portefeuille" icon="ti-briefcase" label="Portefeuille" info={`${totalCibles} cible${totalCibles > 1 ? 's' : ''} attribuée${totalCibles > 1 ? 's' : ''}`} tone={TONES.terrain} />
              <T id="campagnes" icon="ti-target" label="Campagnes" info={`${campagnes.length} en cours`} tone={TONES.equipe} />
              <T id="objectifs" icon="ti-flag" label="Objectifs" info={objectifs.length > 0 ? `${objectifs.length} défini${objectifs.length > 1 ? 's' : ''} ce mois` : 'À définir'} tone={TONES.business} />
              <T id="planification" icon="ti-calendar-event" label="Planning" info={`${plansAVenir} visite${plansAVenir > 1 ? 's' : ''} à venir`} tone={TONES.terrain} />
              <T id="coaching" icon="ti-trophy" label="Coaching" info="Évaluer un délégué" tone={TONES.analyse} />
              <T id="rapports" icon="ti-file-text" label="Visites & comptes rendus" info={`${visites.length} visite${visites.length > 1 ? 's' : ''}`} tone={TONES.terrain} />
              <T id="carte" icon="ti-map-2" label="Carte" info="Visites sur le terrain" tone={TONES.terrain} />
            </div>
          </div>

          {/* Performance */}
          <div>
            <p style={sectionTitleStyle}>Performance</p>
            <div className="mt-perf">
              <div className="mt-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <p style={{ fontSize: 'var(--mt-h2)', fontWeight: 700, color: C.text, margin: 0 }}>Top délégués</p>
                  <button onClick={() => navigate('stats-avancees')} className="mt-link">Voir tout</button>
                </div>
                {perfDelegates.length === 0 ? (
                  <p style={{ fontSize: 'var(--mt-body)', color: C.textSecondary }}>Aucune visite enregistrée.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                    {perfDelegates.map((d, i) => (
                      <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ width: 20, fontSize: 'var(--mt-label)', fontWeight: 800, color: i === 0 ? '#B45309' : C.textSecondary }}>{i + 1}</span>
                        <span style={{ fontSize: 'var(--mt-body)', color: C.text, width: 130, flexShrink: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 500 }}>{d.prenom} {d.nom}</span>
                        <div style={{ flex: 1, background: C.neutralTint, borderRadius: 6, height: 8 }}>
                          <div style={{ width: `${(d.count / maxPerf) * 100}%`, background: C.primary, height: 8, borderRadius: 6 }} />
                        </div>
                        <span style={{ fontSize: 'var(--mt-body)', color: C.text, width: 28, textAlign: 'right', fontWeight: 700 }}>{d.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <p style={{ fontSize: 'var(--mt-h2)', fontWeight: 700, color: C.text, margin: 0 }}>Campagnes actives</p>
                  <button onClick={() => navigate('campagnes')} className="mt-link">Gérer</button>
                </div>
                {perfCampagnes.length === 0 ? (
                  <p style={{ fontSize: 'var(--mt-body)', color: C.textSecondary }}>Aucune campagne active.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {perfCampagnes.map(c => (
                      <div key={c.id}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 5 }}>
                          <span style={{ fontSize: 'var(--mt-body)', color: C.text, fontWeight: 500 }}>{c.nom}</span>
                          <span style={{ fontSize: 'var(--mt-label)', color: C.textSecondary, whiteSpace: 'nowrap' }}>{c.pct !== null ? `${c.pct}%` : `${c.count} visites`}</span>
                        </div>
                        {c.pct !== null && (
                          <div style={{ background: C.neutralTint, borderRadius: 6, height: 8 }}>
                            <div style={{ width: `${c.pct}%`, background: niveau(c.pct), height: 8, borderRadius: 6 }} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div>
            <p style={sectionTitleStyle}>Produits & ventes</p>
            <div className="mt-tiles">
              <T id="produits" icon="ti-pill" label="Produits" info="Catalogue des labos" tone={TONES.business} />
              <T id="contenu" icon="ti-books" label="Bibliothèque" info="Supports de visite" tone={TONES.business} />
              <T id="ventes" icon="ti-building-store" label="Ventes grossistes" info="Import de l'extranet" tone={TONES.business} />
              <T id="correlation" icon="ti-chart-dots" label="Corrélation" info="Visites vs ventes" tone={TONES.business} />
            </div>
          </div>

          <div>
            <p style={sectionTitleStyle}>Analyse & reporting</p>
            <div className="mt-tiles">
              <T id="statistiques" icon="ti-chart-bar" label="Statistiques" info="Activité de l'équipe" tone={TONES.analyse} />
              <T id="stats-avancees" icon="ti-chart-line" label="Stats avancées" info="Scores et tendances" tone={TONES.analyse} />
              <T id="pdf" icon="ti-file-download" label="Export PDF" info="Rapport à partager" tone={TONES.analyse} />
              <T id="fichiers" icon="ti-folder" label="Fichiers stats" info="Documents déposés" tone={TONES.analyse} />
            </div>
          </div>

        </div>
      </div>

      <BottomNav current="dashboard" navigate={navigateRoot} unreadCount={unreadCount} />
    </div>
  )
}