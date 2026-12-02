import { useState, useEffect } from 'react'
import { supabase } from '../supabase'

export default function DashboardLabo({ profile, session }) {
  const [stats, setStats] = useState(null)
  const [campagnes, setCampagnes] = useState([])
  const [produits, setProduits] = useState([])
  const [visites, setVisites] = useState([])
  const [ventes, setVentes] = useState([])
  const [assets, setAssets] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('dashboard')
  const [filterMonth, setFilterMonth] = useState(new Date().getMonth() + 1)
  const [filterYear, setFilterYear] = useState(new Date().getFullYear())

  const MONTHS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc']

  useEffect(() => { fetchAll() }, [])

  const fetchAll = async () => {
    const [{ data: c }, { data: p }, { data: ve }, { data: a }] = await Promise.all([
      supabase.from('campaigns').select('*').eq('agence_id', profile.agence_id).eq('laboratoire_id', profile.laboratory_id).order('created_at', { ascending: false }),
      supabase.from('produits').select('*').eq('agence_id', profile.agence_id).eq('laboratoire_id', profile.laboratory_id).order('nom'),
      supabase.from('aggregated_sales').select('*, produits(nom)').eq('agence_id', profile.agence_id).eq('laboratoire_id', profile.laboratory_id).order('period_year', { ascending: false }).order('period_month', { ascending: false }),
      supabase.from('content_assets').select('*').eq('agence_id', profile.agence_id).eq('laboratoire_id', profile.laboratory_id).order('created_at', { ascending: false })
    ])

    const campaignIds = (c || []).map(x => x.id)
    let visitesLabo = []
    if (campaignIds.length > 0) {
      const { data: vl } = await supabase.from('visites')
        .select('*, delegates(nom, prenom), healthcare_professionals(nom, prenom, potential)')
        .eq('agence_id', profile.agence_id)
        .in('campaign_id', campaignIds)
        .order('created_at', { ascending: false })
      visitesLabo = vl || []
    }

    setCampagnes(c || [])
    setProduits(p || [])
    setVisites(visitesLabo)
    setVentes(ve || [])
    setAssets(a || [])

    const realisees = visitesLabo.filter(v => v.statut === 'Réalisée')
    const validated = visitesLabo.filter(v => v.confidence_status === 'validated')
    const totalVentes = (ve || []).reduce((s, v) => s + v.total_quantity, 0)

    setStats({
      campagnes: (c || []).length,
      campagnesActives: (c || []).filter(x => x.statut === 'active').length,
      produits: (p || []).length,
      visites: visitesLabo.length,
      realisees: realisees.length,
      validated: validated.length,
      totalVentes,
      assets: (a || []).length,
      assetsPublies: (a || []).filter(x => x.is_published).length
    })
    setLoading(false)
  }

  const filteredVentes = ventes.filter(v => v.period_month === filterMonth && v.period_year === filterYear)

  const STATUT_COLORS = {
    draft: 'bg-[#EEF1F4] text-[#5B6B85]',
    active: 'bg-[#E7F5EF] text-[#087F5B]',
    paused: 'bg-[#FEF3E2] text-[#B45309]',
    completed: 'bg-[#E8F0FE] text-[#2563EB]',
    cancelled: 'bg-[#FDE8E8] text-[#DC2626]'
  }
  const STATUT_LABELS = { draft: 'Brouillon', active: 'Active', paused: 'En pause', completed: 'Terminée', cancelled: 'Annulée' }

  const niveau = (pct) => pct >= 80 ? '#15803D' : pct >= 50 ? '#F59E0B' : '#DC2626'
  const dateFr = (d) => d ? new Date(d).toLocaleDateString('fr-FR') : '—'
  const salut = new Date().getHours() < 18 ? 'Bonjour' : 'Bonsoir'
  const totalPeriode = filteredVentes.reduce((s, v) => s + (v.total_quantity || 0), 0)
  const tauxRealisation = stats?.visites > 0 ? Math.round((stats.realisees / stats.visites) * 100) : null

  const Titre = ({ children }) => <p className="text-xs font-bold text-[#5B6B85] uppercase tracking-wider mb-3">{children}</p>
  const Kpi = ({ label, value, icon, tone, sub }) => (
    <div className="bg-white rounded-2xl border border-[#E1E7EC] p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-[#5B6B85] font-semibold">{label}</p>
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-[17px] flex-shrink-0 ${tone}`}><i className={`ti ${icon}`}></i></span>
      </div>
      <p className="text-[26px] sm:text-[28px] font-extrabold text-[#172B4D] leading-tight mt-1.5">{value}</p>
      {sub && <p className="text-xs text-[#5B6B85] mt-1">{sub}</p>}
    </div>
  )
  const Vide = ({ icon, texte }) => (
    <div className="bg-white rounded-2xl p-8 text-center border border-[#E1E7EC]">
      <span className="w-12 h-12 mx-auto rounded-2xl bg-[#F0F2F5] text-[#5B6B85] flex items-center justify-center text-2xl mb-3"><i className={`ti ${icon}`}></i></span>
      <p className="text-[#5B6B85] text-sm font-medium">{texte}</p>
    </div>
  )
  const Potentiel = ({ p }) => (
    <span className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center flex-shrink-0 ${
      p === 'A' ? 'bg-[#FDE8E8] text-[#DC2626]' : p === 'B' ? 'bg-[#FEF3E2] text-[#B45309]' : 'bg-[#EEF1F4] text-[#5B6B85]'
    }`}>{p || '—'}</span>
  )

  if (loading) return (
    <div className="min-h-screen bg-[#F4F7F9] flex items-center justify-center">
      <p className="text-[#087F5B] font-medium">Chargement...</p>
    </div>
  )

  const TABS = [
    { id: 'dashboard', label: 'Tableau de bord', icon: 'ti-layout-dashboard' },
    { id: 'campagnes', label: 'Campagnes', icon: 'ti-target' },
    { id: 'produits', label: 'Produits', icon: 'ti-pill' },
    { id: 'ventes', label: 'Ventes', icon: 'ti-chart-bar' },
    { id: 'contenu', label: 'Supports', icon: 'ti-books' },
  ]

  return (
    <div className="min-h-screen bg-[#F4F7F9]">
      {/* En-tête */}
      <div className="bg-[#172B4D] px-4 sm:px-6 py-3" style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}>
        <div className="max-w-[1180px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#5FD9AE]/15 flex items-center justify-center flex-shrink-0">
              <i className="ti ti-flask text-[21px] text-[#5FD9AE]"></i>
            </span>
            <div className="min-w-0">
              <p className="text-white font-extrabold text-base leading-tight">MedTrack</p>
              <p className="text-[#9AA9C2] text-[11px] font-bold uppercase tracking-wide truncate">Espace laboratoire</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={fetchAll} title="Actualiser" aria-label="Actualiser"
              className="w-10 h-10 rounded-xl text-[#D7DEEA] hover:bg-white/10 flex items-center justify-center text-xl">
              <i className="ti ti-refresh"></i>
            </button>
            <button onClick={() => supabase.auth.signOut()} title="Se déconnecter" aria-label="Se déconnecter"
              className="w-10 h-10 rounded-xl text-[#8FA0BC] hover:bg-white/10 flex items-center justify-center text-xl">
              <i className="ti ti-logout"></i>
            </button>
          </div>
        </div>
      </div>

      {/* Onglets (défilent horizontalement sur téléphone) */}
      <div className="bg-white border-b border-[#E1E7EC] sticky top-0 z-30">
        <div className="max-w-[1180px] mx-auto px-2 sm:px-6 flex overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex-shrink-0 px-3 sm:px-4 py-3 text-sm font-semibold flex items-center gap-1.5 border-b-2 transition-colors ${
                tab === t.id ? 'text-[#087F5B] border-[#087F5B]' : 'text-[#5B6B85] border-transparent hover:text-[#172B4D]'
              }`}>
              <i className={`ti ${t.icon} text-base`}></i>{t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-5 flex flex-col gap-6 pb-12">

        {tab === 'dashboard' && stats && (
          <>
            <div>
              <h1 className="text-xl sm:text-[22px] font-extrabold text-[#172B4D]">{salut}</h1>
              <p className="text-sm text-[#5B6B85]">Suivi de vos campagnes menées sur le terrain</p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <Kpi label="Campagnes actives" value={stats.campagnesActives} icon="ti-target" tone="bg-[#EAF6F1] text-[#087F5B]" sub={`${stats.campagnes} au total`} />
              <Kpi label="Visites terrain" value={stats.visites} icon="ti-map-pin-check" tone="bg-[#FEF6E7] text-[#B45309]" sub={`${stats.realisees} réalisées`} />
              <Kpi label="Visites validées" value={stats.validated} icon="ti-shield-check" tone="bg-[#E9F9EE] text-[#15803D]" sub="Contrôle GPS et durée réussi" />
              <Kpi label="Unités vendues" value={stats.totalVentes.toLocaleString('fr-FR')} icon="ti-chart-bar" tone="bg-[#EDF3FE] text-[#2563EB]" sub="Toutes périodes" />
              <Kpi label="Produits" value={stats.produits} icon="ti-pill" tone="bg-[#F3EEFF] text-[#7C3AED]" />
              <Kpi label="Supports publiés" value={stats.assetsPublies} icon="ti-books" tone="bg-[#F0F2F5] text-[#5B6B85]" sub={`${stats.assets} au total`} />
            </div>

            {tauxRealisation !== null && (
              <div className="bg-white rounded-2xl p-4 border border-[#E1E7EC]">
                <div className="flex justify-between items-baseline">
                  <p className="text-sm font-semibold text-[#172B4D]">Taux de réalisation</p>
                  <p className="text-xl font-extrabold" style={{ color: niveau(tauxRealisation) }}>{tauxRealisation}%</p>
                </div>
                <div className="bg-[#F0F2F5] rounded-full h-2 mt-3 overflow-hidden">
                  <div className="h-2 rounded-full" style={{ width: `${tauxRealisation}%`, background: niveau(tauxRealisation) }} />
                </div>
                <p className="text-xs text-[#5B6B85] mt-2">{stats.realisees} visites réalisées sur {stats.visites}</p>
              </div>
            )}

            {visites.length > 0 && (
              <div>
                <Titre>Activité terrain récente</Titre>
                <div className="bg-white rounded-2xl border border-[#E1E7EC] divide-y divide-[#F0F2F5] overflow-hidden">
                  {visites.slice(0, 5).map(v => (
                    <div key={v.id} className="flex items-center gap-3 px-4 py-3">
                      <Potentiel p={v.healthcare_professionals?.potential} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-[#172B4D] truncate">
                          {v.healthcare_professionals ? `${v.healthcare_professionals.prenom} ${v.healthcare_professionals.nom}` : v.nom_contact || '—'}
                        </p>
                        <p className="text-xs text-[#5B6B85] truncate">
                          {v.delegates?.prenom} {v.delegates?.nom} · {dateFr(v.created_at)}
                        </p>
                      </div>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${
                        v.statut === 'Réalisée' ? 'bg-[#E7F5EF] text-[#087F5B]' : 'bg-[#FDE8E8] text-[#DC2626]'
                      }`}>{v.statut}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'campagnes' && (
          <div>
            <Titre>{campagnes.length} campagne{campagnes.length > 1 ? 's' : ''}</Titre>
            {campagnes.length === 0 ? (
              <Vide icon="ti-target" texte="Aucune campagne" />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {campagnes.map(c => {
                  const cvs = visites.filter(v => v.campaign_id === c.id)
                  const realisees = cvs.filter(v => v.statut === 'Réalisée')
                  const progress = c.visits_objective > 0 ? Math.min(Math.round((realisees.length / c.visits_objective) * 100), 100) : 0
                  return (
                    <div key={c.id} className="bg-white rounded-2xl p-4 border border-[#E1E7EC]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-bold text-[#172B4D] text-sm">{c.nom}</p>
                          <p className="text-xs text-[#5B6B85] flex items-center gap-1 mt-0.5">
                            <i className="ti ti-calendar"></i>{dateFr(c.start_date)} → {dateFr(c.end_date)}
                          </p>
                        </div>
                        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0 ${STATUT_COLORS[c.statut] || STATUT_COLORS.draft}`}>
                          {STATUT_LABELS[c.statut] || c.statut}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between mt-4">
                        <p className="text-sm text-[#5B6B85]">
                          <span className="text-lg font-extrabold text-[#172B4D]">{realisees.length}</span>
                          {c.visits_objective > 0 ? ` / ${c.visits_objective} visites` : ' visites réalisées'}
                        </p>
                        {c.visits_objective > 0 && <p className="text-sm font-bold" style={{ color: niveau(progress) }}>{progress}%</p>}
                      </div>
                      {c.visits_objective > 0 && (
                        <div className="bg-[#F0F2F5] rounded-full h-2 mt-2 overflow-hidden">
                          <div className="h-2 rounded-full" style={{ width: `${progress}%`, background: niveau(progress) }} />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'produits' && (
          <div>
            <Titre>{produits.length} produit{produits.length > 1 ? 's' : ''}</Titre>
            {produits.length === 0 ? (
              <Vide icon="ti-pill" texte="Aucun produit" />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {produits.map(p => (
                  <div key={p.id} className="bg-white rounded-2xl p-4 border border-[#E1E7EC] flex gap-3">
                    <span className="w-10 h-10 rounded-xl bg-[#F3EEFF] text-[#7C3AED] flex items-center justify-center text-xl flex-shrink-0"><i className="ti ti-pill"></i></span>
                    <div className="min-w-0">
                      <p className="font-bold text-[#172B4D] text-sm">{p.nom}</p>
                      {p.dci && <p className="text-xs text-[#5B6B85]">DCI : {p.dci}</p>}
                      <div className="flex gap-1.5 mt-2 flex-wrap">
                        {p.dosage && <span className="text-xs bg-[#E8F0FE] text-[#2563EB] font-semibold px-2 py-0.5 rounded-full">{p.dosage}</span>}
                        {p.forme && <span className="text-xs bg-[#EEF1F4] text-[#5B6B85] font-semibold px-2 py-0.5 rounded-full">{p.forme}</span>}
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                          p.statut_produit === 'Normal' ? 'bg-[#E7F5EF] text-[#087F5B]' :
                          p.statut_produit === 'Arrêt de distribution' ? 'bg-[#FEF3E2] text-[#B45309]' :
                          'bg-[#FDE8E8] text-[#DC2626]'
                        }`}>{p.statut_produit}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'ventes' && (
          <>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex gap-1.5 overflow-x-auto flex-1" style={{ scrollbarWidth: 'none' }}>
                {MONTHS.map((m, i) => (
                  <button key={m} onClick={() => setFilterMonth(i + 1)}
                    // Sur téléphone, le mois choisi reste visible dans la bande qui défile
                    ref={el => { if (el && filterMonth === i + 1) el.scrollIntoView({ inline: 'center', block: 'nearest' }) }}
                    className={`flex-shrink-0 px-3 py-2 rounded-xl text-sm font-semibold border ${
                      filterMonth === i + 1 ? 'bg-[#087F5B] text-white border-[#087F5B]' : 'bg-white text-[#5B6B85] border-[#E1E7EC]'
                    }`}>{m}</button>
                ))}
              </div>
              <div className="flex items-center gap-1 bg-white border border-[#E1E7EC] rounded-xl px-1 self-start">
                <button onClick={() => setFilterYear(y => y - 1)} aria-label="Année précédente" className="w-9 h-9 flex items-center justify-center text-[#5B6B85]"><i className="ti ti-chevron-left"></i></button>
                <span className="text-sm font-bold text-[#172B4D] w-12 text-center">{filterYear}</span>
                <button onClick={() => setFilterYear(y => y + 1)} aria-label="Année suivante" className="w-9 h-9 flex items-center justify-center text-[#5B6B85]"><i className="ti ti-chevron-right"></i></button>
              </div>
            </div>

            <div className="bg-[#172B4D] rounded-2xl p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-[#9AA9C2] text-xs font-bold uppercase tracking-wide">Total {MONTHS[filterMonth - 1]} {filterYear}</p>
                <p className="text-white text-3xl font-extrabold mt-1">{totalPeriode.toLocaleString('fr-FR')}</p>
                <p className="text-[#9AA9C2] text-xs mt-0.5">unités vendues · {filteredVentes.length} produit{filteredVentes.length > 1 ? 's' : ''}</p>
              </div>
              <span className="w-12 h-12 rounded-2xl bg-white/10 text-[#5FD9AE] flex items-center justify-center text-2xl"><i className="ti ti-chart-bar"></i></span>
            </div>

            {filteredVentes.length === 0 ? (
              <Vide icon="ti-chart-bar-off" texte="Aucune donnée pour cette période" />
            ) : (
              <div className="bg-white rounded-2xl border border-[#E1E7EC] divide-y divide-[#F0F2F5] overflow-hidden">
                {filteredVentes.map(v => (
                  <div key={v.id} className="px-4 py-3 flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-[#172B4D] text-sm truncate">{v.produits?.nom}</p>
                      <p className="text-xs text-[#5B6B85]">
                        {v.wholesaler_count} grossiste{v.wholesaler_count > 1 ? 's' : ''}
                        {v.total_amount > 0 && ` · ${v.total_amount.toLocaleString('fr-FR')} XOF`}
                      </p>
                      <div className="bg-[#F0F2F5] rounded-full h-1.5 mt-2 overflow-hidden">
                        <div className="h-1.5 rounded-full bg-[#087F5B]" style={{ width: `${totalPeriode > 0 ? Math.round(((v.total_quantity || 0) / totalPeriode) * 100) : 0}%` }} />
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="font-extrabold text-[#172B4D] text-lg">{(v.total_quantity || 0).toLocaleString('fr-FR')}</p>
                      <p className="text-xs text-[#5B6B85]">unités</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'contenu' && (
          <div>
            <Titre>{assets.length} support{assets.length > 1 ? 's' : ''} · {assets.filter(a => a.is_published).length} publié{assets.filter(a => a.is_published).length > 1 ? 's' : ''}</Titre>
            {assets.length === 0 ? (
              <Vide icon="ti-books" texte="Aucun support e-detailing" />
            ) : (
              <div className="bg-white rounded-2xl border border-[#E1E7EC] divide-y divide-[#F0F2F5] overflow-hidden">
                {assets.map(a => (
                  <div key={a.id} className="px-4 py-3 flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-[#FEF6E7] text-[#B45309] flex items-center justify-center text-xl flex-shrink-0">
                      <i className={`ti ${a.type === 'pdf' ? 'ti-file-type-pdf' : a.type === 'video' ? 'ti-movie' : a.type === 'image' ? 'ti-photo' : a.type === 'presentation' ? 'ti-presentation' : 'ti-file-text'}`}></i>
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-[#172B4D] text-sm truncate">{a.nom}</p>
                      <div className="flex gap-2 mt-1 items-center">
                        <span className="text-xs text-[#5B6B85] font-semibold">{(a.type || '').toUpperCase()} · v{a.version}</span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                          a.is_published ? 'bg-[#E7F5EF] text-[#087F5B]' : 'bg-[#EEF1F4] text-[#5B6B85]'
                        }`}>
                          {a.is_published ? 'Publié' : 'Brouillon'}
                        </span>
                      </div>
                    </div>
                    <a href={a.file_url} target="_blank" rel="noreferrer"
                      className="bg-[#EDF3FE] text-[#2563EB] px-3 py-2 rounded-xl text-xs font-semibold flex-shrink-0 flex items-center gap-1">
                      <i className="ti ti-eye text-sm"></i> Voir
                    </a>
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