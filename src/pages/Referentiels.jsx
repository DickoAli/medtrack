import { useState, useEffect, useMemo } from 'react'
import * as XLSX from 'xlsx'
import { supabase } from '../supabase'
import VariationsPrix from './VariationsPrix'

// =============================================================================
// Référentiels des ventes — réservé au Super Admin
// Base des pharmacies par ville + catalogues produits des grossistes (labo, prix
// de cession). Les agences n'y ont aucun accès : la base les protège même si
// quelqu'un contourne l'application (script ventes_zone_lot1_referentiels_v2.sql).
// =============================================================================

// Même nettoyage que la fonction SQL mt_normalize : majuscules, sans accents,
// sans + ni *, sans ponctuation, espaces réduits.
export const normalize = (s) => (s ?? '').toString()
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()

const CHUNK = 500
const ZONE_GENERIQUE = 'BAMAKO'

// Lecture paginée : Supabase ne renvoie que 1 000 lignes par requête
async function fetchAll(build) {
  let all = [], from = 0
  for (;;) {
    const { data, error } = await build().range(from, from + 999)
    if (error) throw error
    all = all.concat(data || [])
    if (!data || data.length < 1000) return all
    from += 1000
  }
}

// Fichier Excel/CSV -> lignes (tableau de tableaux)
async function readSheet(file) {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true })
}

// Trouve la ligne d'en-tête et les colonnes d'après leurs noms
function findColumns(rows, patterns) {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const cells = rows[r].map(c => normalize(c))
    const cols = {}
    for (const [key, re] of Object.entries(patterns)) {
      const i = cells.findIndex(c => re.test(c))
      if (i >= 0) cols[key] = i
    }
    if (Object.keys(cols).length === Object.keys(patterns).length) return { header: r, cols }
  }
  return null
}

const toNumber = (v) => {
  if (typeof v === 'number') return v
  const s = (v ?? '').toString().replace(/[\s  ]/g, '').replace(',', '.').replace(/[^0-9.-]/g, '')
  return s === '' ? null : Number(s)
}

const typeCompte = (nom) => /DELEGU/.test(normalize(nom)) ? 'delegue' : 'pharmacie'

const fmt = (n) => (n ?? 0).toLocaleString('fr-FR')

function firstDayOfQuarter(d = new Date()) {
  const m = Math.floor(d.getMonth() / 3) * 3
  return `${d.getFullYear()}-${String(m + 1).padStart(2, '0')}-01`
}

function exportExcel(rows, sheetName, fileName) {
  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName)
  XLSX.writeFile(wb, fileName)
}

// ---------- Petites briques visuelles ----------
const card = 'bg-white rounded-2xl border border-[#E1E7EC]'
const champ = 'w-full p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm text-[#172B4D] focus:outline-none focus:border-[#087F5B]'

function Stat({ label, value, tone = 'text-[#172B4D]' }) {
  return (
    <div className={`${card} p-3`}>
      <p className="text-xs text-[#5B6B85] font-semibold">{label}</p>
      <p className={`text-xl font-extrabold mt-0.5 ${tone}`}>{value}</p>
    </div>
  )
}

function DropZone({ label, hint, accept, onFile, busy }) {
  return (
    <label className={`block border-2 border-dashed border-[#C9D3DD] rounded-2xl p-5 text-center bg-white ${busy ? 'opacity-60' : 'cursor-pointer hover:border-[#087F5B]'}`}>
      <i className="ti ti-file-spreadsheet text-3xl text-[#087F5B]"></i>
      <p className="text-sm font-semibold text-[#172B4D] mt-1">{busy ? 'Lecture du fichier…' : label}</p>
      <p className="text-xs text-[#5B6B85] mt-0.5">{hint}</p>
      <input type="file" accept={accept} className="hidden" disabled={busy}
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
    </label>
  )
}

// =============================================================================
export default function Referentiels({ onBack, profile }) {
  const [tab, setTab] = useState('pharmacies')
  const TABS = [
    { id: 'pharmacies', label: 'Pharmacies', icon: 'ti-building-store' },
    { id: 'catalogues', label: 'Catalogues', icon: 'ti-list-details' },
    { id: 'prix', label: 'Variations de prix', icon: 'ti-arrows-up-down' },
    { id: 'completer', label: 'À compléter', icon: 'ti-checklist' },
  ]
  const [aFaire, setAFaire] = useState(0)
  useEffect(() => {
    supabase.from('ventes_a_completer').select('id', { count: 'exact', head: true }).eq('statut', 'ouvert')
      .then(({ count }) => setAFaire(count || 0))
  }, [tab])
  return (
    <div className="min-h-screen bg-[#F4F7F9]">
      <div className="bg-[#172B4D] px-4 sm:px-6 py-3" style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}>
        <div className="max-w-[1180px] mx-auto flex items-center gap-2">
          <button onClick={onBack} aria-label="Retour" className="w-10 h-10 rounded-xl text-white hover:bg-white/10 flex items-center justify-center text-xl">
            <i className="ti ti-arrow-left"></i>
          </button>
          <div>
            <h1 className="text-white font-bold text-base leading-tight">Référentiels des ventes</h1>
            <p className="text-[#9AA9C2] text-[11px] font-bold uppercase tracking-wide">Super Admin · invisible pour les agences</p>
          </div>
        </div>
      </div>
      <div className="bg-white border-b border-[#E1E7EC]">
        <div className="max-w-[1180px] mx-auto px-2 sm:px-6 flex overflow-x-auto">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-3 sm:px-4 py-3 text-sm font-semibold flex items-center gap-1.5 border-b-2 whitespace-nowrap ${tab === t.id ? 'text-[#087F5B] border-[#087F5B]' : 'text-[#5B6B85] border-transparent'}`}>
              <i className={`ti ${t.icon} text-base`}></i>{t.label}
              {t.id === 'completer' && aFaire > 0 && <span className="ml-1 text-[10px] font-bold px-1.5 rounded-full bg-[#DC2626] text-white">{aFaire}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-5 pb-12">
        {tab === 'pharmacies' && <Pharmacies />}
        {tab === 'catalogues' && <Catalogues profile={profile} />}
        {tab === 'prix' && <VariationsPrix />}
        {tab === 'completer' && <ACompleter onChange={setAFaire} />}
      </div>
    </div>
  )
}

// =============================================================================
// PHARMACIES
// =============================================================================
function Pharmacies() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [zone, setZone] = useState('')
  const [editing, setEditing] = useState(null)       // { id, ville, zone, type_compte }
  const [preview, setPreview] = useState(null)       // résultat de l'analyse d'un fichier
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [adding, setAdding] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      setRows(await fetchAll(() => supabase.from('pharmacies').select('*').order('nom')))
    } catch (e) { alert('Chargement impossible : ' + e.message) }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const zones = useMemo(() => {
    const m = {}
    rows.forEach(r => { const z = r.zone || '(sans zone)'; m[z] = (m[z] || 0) + 1 })
    return Object.entries(m).sort((a, b) => b[1] - a[1])
  }, [rows])

  const filtered = useMemo(() => {
    const q = normalize(search)
    return rows.filter(r => (!zone || (r.zone || '(sans zone)') === zone) && (!q || r.nom_norm.includes(q)))
  }, [rows, search, zone])

  // ---------- Analyse du fichier avant enregistrement ----------
  const analyse = async (file) => {
    setBusy(true); setMsg('')
    try {
      const sheet = await readSheet(file)
      const found = findColumns(sheet, { nom: /RAISON|CLIENT|NOM/, ville: /VILLE/, zone: /REGION|ZONE/ })
      if (!found) { alert('Colonnes introuvables. Le fichier doit avoir les colonnes Raison sociale, Ville et REGION.'); setBusy(false); return }
      const { header, cols } = found
      const groups = new Map()
      let lignes = 0
      for (const r of sheet.slice(header + 1)) {
        const nom = (r[cols.nom] ?? '').toString().trim()
        if (!nom) continue
        lignes++
        const k = normalize(nom)
        if (!k) continue
        const item = { nom, ville: (r[cols.ville] ?? '').toString().trim() || null, zone: (r[cols.zone] ?? '').toString().trim() || null }
        if (!groups.has(k)) groups.set(k, [])
        groups.get(k).push(item)
      }
      const items = [], doublons = [], conflits = []
      for (const [k, list] of groups) {
        const zonesDiff = [...new Set(list.map(i => i.zone || ''))]
        // Zones différentes : on garde la plus précise (une commune plutôt que « BAMAKO »)
        const choisi = list.find(i => i.zone && i.zone.toUpperCase() !== ZONE_GENERIQUE) || list[0]
        if (list.length > 1) (zonesDiff.length > 1 ? conflits : doublons).push({ k, list, choisi })
        items.push({ ...choisi, k })
      }
      const existants = new Map(rows.map(r => [r.nom_norm, r]))
      let nouveaux = 0, modifies = 0
      items.forEach(i => {
        const e = existants.get(i.k)
        if (!e) nouveaux++
        else if ((e.ville || null) !== i.ville || (e.zone || null) !== i.zone) modifies++
      })
      setPreview({ fichier: file.name, lignes, items, doublons, conflits, nouveaux, modifies, inchanges: items.length - nouveaux - modifies })
    } catch (e) { alert('Lecture impossible : ' + e.message) }
    setBusy(false)
  }

  const enregistrer = async () => {
    setBusy(true)
    const payload = preview.items.map(i => ({ nom: i.nom, ville: i.ville, zone: i.zone, type_compte: typeCompte(i.nom) }))
    for (let i = 0; i < payload.length; i += CHUNK) {
      const { error } = await supabase.from('pharmacies').upsert(payload.slice(i, i + CHUNK), { onConflict: 'nom_norm' })
      if (error) { alert(`Arrêt à la ligne ${i + 1} : ${error.message}`); setBusy(false); load(); return }
    }
    setMsg(`${fmt(payload.length)} pharmacies enregistrées : ${fmt(preview.nouveaux)} nouvelles, ${fmt(preview.modifies)} mises à jour.`)
    setPreview(null); setBusy(false); load()
  }

  const saveEdit = async () => {
    const { error } = await supabase.from('pharmacies')
      .update({ ville: editing.ville || null, zone: editing.zone || null, type_compte: editing.type_compte, actif: editing.actif })
      .eq('id', editing.id)
    if (error) { alert(error.message); return }
    setEditing(null); load()
  }

  const saveAdd = async () => {
    if (!adding.nom?.trim()) { alert('Le nom est obligatoire'); return }
    const { error } = await supabase.from('pharmacies').insert({
      nom: adding.nom.trim(), ville: adding.ville || null, zone: adding.zone || null, type_compte: typeCompte(adding.nom),
    })
    if (error) { alert(error.code === '23505' ? 'Cette pharmacie existe déjà (même nom après nettoyage).' : error.message); return }
    setAdding(null); load()
  }

  const exporter = () => exportExcel(
    rows.map(r => ({ 'Raison sociale': r.nom, Ville: r.ville, REGION: r.zone, Type: r.type_compte, Actif: r.actif ? 'oui' : 'non' })),
    'Pharmacies', `MedTrack_pharmacies_${new Date().toISOString().slice(0, 10)}.xlsx`)

  if (loading) return <p className="text-[#087F5B] font-medium">Chargement…</p>

  return (
    <div className="flex flex-col gap-5">
      {msg && (
        <div className="bg-[#E7F5EF] border border-[#087F5B]/20 rounded-2xl p-3 flex items-center gap-2">
          <i className="ti ti-circle-check text-[#087F5B] text-lg"></i><p className="text-sm text-[#087F5B] font-semibold">{msg}</p>
        </div>
      )}

      {/* Aperçu d'un fichier déposé */}
      {preview ? (
        <div className={`${card} p-4 flex flex-col gap-4`}>
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-[#172B4D]">Aperçu · {preview.fichier}</p>
            <button onClick={() => setPreview(null)} className="text-sm text-[#5B6B85] font-semibold">Annuler</button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <Stat label="Lignes lues" value={fmt(preview.lignes)} />
            <Stat label="Pharmacies distinctes" value={fmt(preview.items.length)} />
            <Stat label="Nouvelles" value={fmt(preview.nouveaux)} tone="text-[#087F5B]" />
            <Stat label="Mises à jour" value={fmt(preview.modifies)} tone="text-[#2563EB]" />
            <Stat label="Inchangées" value={fmt(preview.inchanges)} tone="text-[#5B6B85]" />
          </div>
          {preview.conflits.length > 0 && (
            <div className="bg-[#FEF6E7] border border-[#F59E0B]/30 rounded-xl p-3">
              <p className="text-sm font-bold text-[#92400E] mb-2">
                {preview.conflits.length} pharmacie{preview.conflits.length > 1 ? 's' : ''} en double avec des zones différentes : la zone la plus précise est gardée
              </p>
              {preview.conflits.map(c => (
                <p key={c.k} className="text-xs text-[#92400E]">
                  <b>{c.list.map(i => i.nom).filter((v, i, a) => a.indexOf(v) === i).join(' / ')}</b> : {c.list.map(i => i.zone || '—').join(', ')} → <b>{c.choisi.zone}</b>
                </p>
              ))}
            </div>
          )}
          {preview.doublons.length > 0 && (
            <p className="text-xs text-[#5B6B85]">
              {preview.doublons.length} doublon{preview.doublons.length > 1 ? 's' : ''} de même zone regroupé{preview.doublons.length > 1 ? 's' : ''} : {preview.doublons.map(d => d.list[0].nom).join(', ')}.
            </p>
          )}
          <p className="text-xs text-[#5B6B85]">Les pharmacies déjà en base mais absentes du fichier sont conservées.</p>
          <button onClick={enregistrer} disabled={busy}
            className="self-start bg-[#087F5B] text-white font-semibold px-5 py-3 rounded-xl text-sm flex items-center gap-2 disabled:opacity-60">
            <i className={`ti ${busy ? 'ti-loader-2 animate-spin' : 'ti-device-floppy'}`}></i>
            {busy ? 'Enregistrement…' : `Enregistrer ${fmt(preview.items.length)} pharmacies`}
          </button>
        </div>
      ) : (
        <DropZone busy={busy} accept=".xlsx,.xls,.csv" onFile={analyse}
          label="Déposer la base clients (Excel ou CSV)"
          hint="Colonnes : Raison sociale, Ville, REGION. Ajoute les nouvelles pharmacies et met à jour les autres." />
      )}

      {/* Synthèse par zone */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <p className="text-xs font-bold text-[#5B6B85] uppercase tracking-wider">{fmt(rows.length)} pharmacies · {zones.length} zones</p>
          <div className="flex gap-2">
            <button onClick={() => setAdding({ nom: '', ville: '', zone: '' })} className="text-sm font-semibold text-[#087F5B] flex items-center gap-1"><i className="ti ti-plus"></i>Ajouter</button>
            <button onClick={exporter} disabled={!rows.length} className="text-sm font-semibold text-[#2563EB] flex items-center gap-1"><i className="ti ti-download"></i>Exporter</button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setZone('')} className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${!zone ? 'bg-[#172B4D] text-white border-[#172B4D]' : 'bg-white text-[#5B6B85] border-[#E1E7EC]'}`}>Toutes</button>
          {zones.map(([z, n]) => (
            <button key={z} onClick={() => setZone(z === zone ? '' : z)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${zone === z ? 'bg-[#087F5B] text-white border-[#087F5B]' : 'bg-white text-[#5B6B85] border-[#E1E7EC]'}`}>
              {z} · {n}
            </button>
          ))}
        </div>
      </div>

      {adding && (
        <div className={`${card} p-4 grid grid-cols-1 md:grid-cols-4 gap-2 items-end`}>
          <input className={champ} placeholder="Raison sociale *" value={adding.nom} onChange={e => setAdding(a => ({ ...a, nom: e.target.value }))} />
          <input className={champ} placeholder="Ville" value={adding.ville} onChange={e => setAdding(a => ({ ...a, ville: e.target.value }))} />
          <input className={champ} placeholder="Zone (REGION)" value={adding.zone} onChange={e => setAdding(a => ({ ...a, zone: e.target.value }))} />
          <div className="flex gap-2">
            <button onClick={saveAdd} className="flex-1 bg-[#087F5B] text-white font-semibold py-2.5 rounded-xl text-sm">Ajouter</button>
            <button onClick={() => setAdding(null)} className="px-3 bg-[#EEF1F4] text-[#5B6B85] rounded-xl text-sm font-semibold">Annuler</button>
          </div>
        </div>
      )}

      <div className="relative">
        <i className="ti ti-search absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3]"></i>
        <input className={`${champ} pl-9`} placeholder="Rechercher une pharmacie…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <div className={`${card} overflow-hidden`}>
        <div className="hidden md:grid grid-cols-12 gap-2 px-4 py-2.5 bg-[#F4F7F9] text-xs font-bold text-[#5B6B85] uppercase tracking-wide">
          <span className="col-span-5">Raison sociale</span><span className="col-span-2">Ville</span><span className="col-span-2">Zone</span><span className="col-span-2">Type</span><span />
        </div>
        {filtered.slice(0, 300).map(r => editing?.id === r.id ? (
          <div key={r.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 px-4 py-3 border-t border-[#F0F2F5] bg-[#F8FAFB] items-center">
            <span className="md:col-span-5 text-sm font-semibold text-[#172B4D]">{r.nom}</span>
            <input className={`${champ} md:col-span-2`} value={editing.ville || ''} onChange={e => setEditing(x => ({ ...x, ville: e.target.value }))} placeholder="Ville" />
            <input className={`${champ} md:col-span-2`} value={editing.zone || ''} onChange={e => setEditing(x => ({ ...x, zone: e.target.value }))} placeholder="Zone" />
            <select className={`${champ} md:col-span-2`} value={editing.type_compte} onChange={e => setEditing(x => ({ ...x, type_compte: e.target.value }))}>
              <option value="pharmacie">Pharmacie</option><option value="delegue">Compte délégué</option>
              <option value="siege">Siège / personnel</option><option value="autre">Autre</option>
            </select>
            <div className="flex gap-1 md:col-span-1 justify-end">
              <button onClick={saveEdit} aria-label="Enregistrer" className="w-9 h-9 rounded-xl bg-[#087F5B] text-white flex items-center justify-center"><i className="ti ti-check"></i></button>
              <button onClick={() => setEditing(null)} aria-label="Annuler" className="w-9 h-9 rounded-xl bg-[#EEF1F4] text-[#5B6B85] flex items-center justify-center"><i className="ti ti-x"></i></button>
            </div>
          </div>
        ) : (
          <div key={r.id} className="grid grid-cols-2 md:grid-cols-12 gap-x-2 gap-y-0.5 px-4 py-2.5 border-t border-[#F0F2F5] items-center">
            <span className="col-span-2 md:col-span-5 text-sm font-semibold text-[#172B4D] truncate">{r.nom}</span>
            <span className="md:col-span-2 text-xs md:text-sm text-[#5B6B85] truncate">{r.ville || '—'}</span>
            <span className="md:col-span-2 text-xs md:text-sm text-[#172B4D] truncate">{r.zone || '—'}</span>
            <span className="hidden md:block md:col-span-2 text-xs text-[#5B6B85]">
              {{ pharmacie: 'Pharmacie', delegue: 'Compte délégué', siege: 'Siège / personnel', autre: 'Autre' }[r.type_compte]}
            </span>
            <button onClick={() => setEditing({ id: r.id, ville: r.ville, zone: r.zone, type_compte: r.type_compte, actif: r.actif })}
              aria-label="Modifier" className="hidden md:flex md:col-span-1 justify-end text-[#5B6B85] hover:text-[#087F5B]"><i className="ti ti-pencil"></i></button>
          </div>
        ))}
        {filtered.length === 0 && <p className="px-4 py-6 text-sm text-[#5B6B85] text-center">Aucune pharmacie.</p>}
        {filtered.length > 300 && <p className="px-4 py-3 text-xs text-[#5B6B85] text-center border-t border-[#F0F2F5]">300 premières sur {fmt(filtered.length)} — affinez la recherche ou choisissez une zone.</p>}
      </div>
    </div>
  )
}

// =============================================================================
// CATALOGUES
// =============================================================================
function Catalogues({ profile }) {
  const [grossistes, setGrossistes] = useState([])
  const [catalogues, setCatalogues] = useState([])
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState(null)
  const [form, setForm] = useState({ grossiste_ref_id: '', date_effet: firstDayOfQuarter(), libelle: '' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState(null)            // catalogue consulté
  const [produits, setProduits] = useState([])
  const [search, setSearch] = useState('')
  const [labo, setLabo] = useState('')
  const [newGrossiste, setNewGrossiste] = useState('')

  const load = async () => {
    setLoading(true)
    const [{ data: g, error: e1 }, { data: c, error: e2 }] = await Promise.all([
      supabase.from('grossistes_ref').select('*').order('nom'),
      supabase.from('catalogues_grossiste').select('*, grossistes_ref(nom)').order('date_effet', { ascending: false }),
    ])
    if (e1 || e2) alert('Chargement impossible : ' + (e1 || e2).message)
    setGrossistes(g || []); setCatalogues(c || [])
    setForm(f => ({ ...f, grossiste_ref_id: f.grossiste_ref_id || g?.[0]?.id || '' }))
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const nomGrossiste = (id) => grossistes.find(g => g.id === id)?.nom || ''
  const libelleAuto = (date, gid) => {
    const d = new Date(date + 'T00:00:00')
    return isNaN(d) ? '' : `${nomGrossiste(gid)} T${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`
  }

  const addGrossiste = async () => {
    if (!newGrossiste.trim()) return
    const { error } = await supabase.from('grossistes_ref').insert({ nom: newGrossiste.trim().toUpperCase() })
    if (error) { alert(error.code === '23505' ? 'Ce grossiste existe déjà.' : error.message); return }
    setNewGrossiste(''); load()
  }

  const analyse = async (file) => {
    setBusy(true); setMsg('')
    try {
      const sheet = await readSheet(file)
      const found = findColumns(sheet, { designation: /DESIGNATION|PRODUIT|LIBELLE/, prix: /CESSION|PRIX/, labo: /LABO/ })
      if (!found) { alert('Colonnes introuvables. Le fichier doit avoir les colonnes Désignation, P. Cession HT et Laboratoire.'); setBusy(false); return }
      const { header, cols } = found
      const seen = new Map()
      let lignes = 0, doublons = 0
      for (const r of sheet.slice(header + 1)) {
        const designation = (r[cols.designation] ?? '').toString().trim()
        if (!designation) continue
        lignes++
        const k = normalize(designation)
        if (seen.has(k)) { doublons++; continue }
        seen.set(k, { designation, prix_cession: toNumber(r[cols.prix]), laboratoire: (r[cols.labo] ?? '').toString().trim() || null })
      }
      const items = [...seen.values()]
      setPreview({
        fichier: file.name, lignes, items, doublons,
        sansLabo: items.filter(i => !i.laboratoire).length,
        sansPrix: items.filter(i => i.prix_cession == null || isNaN(i.prix_cession)).length,
        labos: new Set(items.map(i => i.laboratoire).filter(Boolean)).size,
        exemples: items.slice(0, 6),
      })
      setForm(f => ({ ...f, libelle: f.libelle || libelleAuto(f.date_effet, f.grossiste_ref_id) }))
    } catch (e) { alert('Lecture impossible : ' + e.message) }
    setBusy(false)
  }

  const enregistrer = async () => {
    if (!form.grossiste_ref_id || !form.date_effet) { alert('Choisissez le grossiste et la date d\'effet.'); return }
    const existant = catalogues.find(c => c.grossiste_ref_id === form.grossiste_ref_id && c.date_effet === form.date_effet)
    if (existant && !confirm(`Un catalogue ${existant.libelle || ''} existe déjà à cette date. Le remplacer ?`)) return
    setBusy(true)
    if (existant) {
      const { error } = await supabase.from('catalogues_grossiste').delete().eq('id', existant.id)
      if (error) { alert(error.message); setBusy(false); return }
    }
    const { data: cat, error } = await supabase.from('catalogues_grossiste').insert({
      grossiste_ref_id: form.grossiste_ref_id, date_effet: form.date_effet,
      libelle: form.libelle || libelleAuto(form.date_effet, form.grossiste_ref_id),
      nb_produits: preview.items.length, fichier: preview.fichier, depose_par: profile.id,
    }).select().single()
    if (error) { alert(error.message); setBusy(false); return }
    const rows = preview.items.map(i => ({ ...i, prix_cession: isNaN(i.prix_cession) ? null : i.prix_cession, catalogue_id: cat.id }))
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error: e } = await supabase.from('catalogue_produits').insert(rows.slice(i, i + CHUNK))
      if (e) {
        // Rien à moitié : le catalogue incomplet est retiré
        await supabase.from('catalogues_grossiste').delete().eq('id', cat.id)
        alert(`Catalogue non enregistré (ligne ${i + 1}) : ${e.message}`); setBusy(false); load(); return
      }
    }
    // Les ventes déjà importées sont revalorisées avec ce nouveau catalogue
    const { error: eReval } = await supabase.rpc('mt_revaloriser_tout')
    if (eReval) console.error('Revalorisation :', eReval)
    setMsg(`Catalogue « ${cat.libelle} » enregistré : ${fmt(rows.length)} produits, en vigueur à partir du ${new Date(form.date_effet + 'T00:00:00').toLocaleDateString('fr-FR')}. Les ventes déjà importées ont été revalorisées.`)
    setPreview(null); setForm(f => ({ ...f, libelle: '' })); setBusy(false); load()
  }

  const ouvrir = async (c) => {
    setOpen(c); setProduits([]); setSearch(''); setLabo('')
    try {
      setProduits(await fetchAll(() => supabase.from('catalogue_produits').select('*').eq('catalogue_id', c.id).order('designation')))
    } catch (e) { alert(e.message) }
  }

  const supprimer = async (c) => {
    if (!confirm(`Supprimer le catalogue « ${c.libelle} » et ses ${fmt(c.nb_produits)} produits ?`)) return
    const { error } = await supabase.from('catalogues_grossiste').delete().eq('id', c.id)
    if (error) { alert(error.message); return }
    if (open?.id === c.id) setOpen(null)
    load()
  }

  const labos = useMemo(() => [...new Set(produits.map(p => p.laboratoire || '(sans labo)'))].sort(), [produits])
  const filtres = useMemo(() => {
    const q = normalize(search)
    return produits.filter(p => (!labo || (p.laboratoire || '(sans labo)') === labo) && (!q || p.designation_norm.includes(q)))
  }, [produits, search, labo])

  if (loading) return <p className="text-[#087F5B] font-medium">Chargement…</p>

  return (
    <div className="flex flex-col gap-5">
      {msg && (
        <div className="bg-[#E7F5EF] border border-[#087F5B]/20 rounded-2xl p-3 flex items-center gap-2">
          <i className="ti ti-circle-check text-[#087F5B] text-lg"></i><p className="text-sm text-[#087F5B] font-semibold">{msg}</p>
        </div>
      )}

      {/* Dépôt */}
      <div className={`${card} p-4 flex flex-col gap-3`}>
        <p className="font-bold text-[#172B4D]">Déposer un catalogue</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-semibold text-[#5B6B85] uppercase tracking-wide">Grossiste</label>
            <select className={`${champ} mt-1`} value={form.grossiste_ref_id}
              onChange={e => setForm(f => ({ ...f, grossiste_ref_id: e.target.value, libelle: libelleAuto(f.date_effet, e.target.value) }))}>
              {grossistes.map(g => <option key={g.id} value={g.id}>{g.nom}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-[#5B6B85] uppercase tracking-wide">En vigueur à partir du</label>
            <input type="date" className={`${champ} mt-1`} value={form.date_effet}
              onChange={e => setForm(f => ({ ...f, date_effet: e.target.value, libelle: libelleAuto(e.target.value, f.grossiste_ref_id) }))} />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#5B6B85] uppercase tracking-wide">Libellé</label>
            <input className={`${champ} mt-1`} value={form.libelle} placeholder={libelleAuto(form.date_effet, form.grossiste_ref_id)}
              onChange={e => setForm(f => ({ ...f, libelle: e.target.value }))} />
          </div>
        </div>
        <p className="text-xs text-[#5B6B85]">Les ventes d'un mois seront valorisées avec le dernier catalogue en vigueur ce mois-là.</p>

        {preview ? (
          <div className="flex flex-col gap-3 border-t border-[#F0F2F5] pt-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-[#172B4D]">Aperçu · {preview.fichier}</p>
              <button onClick={() => setPreview(null)} className="text-sm text-[#5B6B85] font-semibold">Annuler</button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <Stat label="Lignes lues" value={fmt(preview.lignes)} />
              <Stat label="Produits" value={fmt(preview.items.length)} tone="text-[#087F5B]" />
              <Stat label="Laboratoires" value={fmt(preview.labos)} />
              <Stat label="Sans laboratoire" value={fmt(preview.sansLabo)} tone={preview.sansLabo ? 'text-[#B45309]' : 'text-[#172B4D]'} />
              <Stat label="Sans prix" value={fmt(preview.sansPrix)} tone={preview.sansPrix ? 'text-[#B45309]' : 'text-[#172B4D]'} />
            </div>
            {preview.doublons > 0 && <p className="text-xs text-[#5B6B85]">{preview.doublons} désignation(s) en double ignorée(s) : la première est gardée.</p>}
            <div className="rounded-xl border border-[#F0F2F5] divide-y divide-[#F0F2F5] text-sm">
              {preview.exemples.map(p => (
                <div key={p.designation} className="px-3 py-2 flex justify-between gap-3">
                  <span className="text-[#172B4D] truncate">{p.designation}</span>
                  <span className="text-[#5B6B85] whitespace-nowrap">{p.laboratoire || '—'} · {p.prix_cession != null ? `${fmt(p.prix_cession)} F` : '—'}</span>
                </div>
              ))}
            </div>
            <button onClick={enregistrer} disabled={busy}
              className="self-start bg-[#087F5B] text-white font-semibold px-5 py-3 rounded-xl text-sm flex items-center gap-2 disabled:opacity-60">
              <i className={`ti ${busy ? 'ti-loader-2 animate-spin' : 'ti-device-floppy'}`}></i>
              {busy ? 'Enregistrement…' : `Enregistrer ${fmt(preview.items.length)} produits`}
            </button>
          </div>
        ) : (
          <DropZone busy={busy} accept=".xlsx,.xls,.csv" onFile={analyse}
            label="Déposer le fichier produits du grossiste"
            hint="Colonnes : Désignation, P. Cession HT, Laboratoire" />
        )}
      </div>

      {/* Liste des catalogues */}
      <div>
        <p className="text-xs font-bold text-[#5B6B85] uppercase tracking-wider mb-3">{catalogues.length} catalogue{catalogues.length > 1 ? 's' : ''}</p>
        {catalogues.length === 0 ? (
          <div className={`${card} p-6 text-center text-sm text-[#5B6B85]`}>Aucun catalogue déposé.</div>
        ) : (
          <div className={`${card} divide-y divide-[#F0F2F5] overflow-hidden`}>
            {catalogues.map(c => (
              <div key={c.id} className={`px-4 py-3 flex items-center gap-3 ${open?.id === c.id ? 'bg-[#F8FAFB]' : ''}`}>
                <span className="w-10 h-10 rounded-xl bg-[#FEF6E7] text-[#B45309] flex items-center justify-center text-xl flex-shrink-0"><i className="ti ti-list-details"></i></span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-[#172B4D]">{c.libelle || c.grossistes_ref?.nom}</p>
                  <p className="text-xs text-[#5B6B85]">{c.grossistes_ref?.nom} · en vigueur depuis le {new Date(c.date_effet + 'T00:00:00').toLocaleDateString('fr-FR')} · {fmt(c.nb_produits)} produits</p>
                </div>
                <button onClick={() => ouvrir(c)} className="text-sm font-semibold text-[#2563EB]">Consulter</button>
                <button onClick={() => supprimer(c)} aria-label="Supprimer" className="w-9 h-9 rounded-xl text-[#DC2626] hover:bg-[#FDEDED] flex items-center justify-center"><i className="ti ti-trash"></i></button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Consultation */}
      {open && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#172B4D]">{open.libelle} · {fmt(filtres.length)} produit{filtres.length > 1 ? 's' : ''}</p>
            <button disabled={!produits.length} onClick={() => exportExcel(
              produits.map(p => ({ 'Désignation': p.designation, 'P. Cession HT': p.prix_cession, Laboratoire: p.laboratoire })),
              'Produits', `MedTrack_${(open.libelle || 'catalogue').replace(/\s+/g, '_')}.xlsx`)}
              className="text-sm font-semibold text-[#2563EB] flex items-center gap-1"><i className="ti ti-download"></i>Exporter</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div className="relative">
              <i className="ti ti-search absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3]"></i>
              <input className={`${champ} pl-9`} placeholder="Rechercher un produit…" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <select className={champ} value={labo} onChange={e => setLabo(e.target.value)}>
              <option value="">Tous les laboratoires ({labos.length})</option>
              {labos.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          <div className={`${card} divide-y divide-[#F0F2F5] overflow-hidden`}>
            {produits.length === 0 && <p className="px-4 py-6 text-sm text-[#5B6B85] text-center">Chargement des produits…</p>}
            {filtres.slice(0, 300).map(p => (
              <div key={p.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <span className="text-sm text-[#172B4D] truncate">{p.designation}</span>
                <span className="text-xs text-[#5B6B85] whitespace-nowrap">
                  <span className={p.laboratoire ? '' : 'text-[#B45309] font-semibold'}>{p.laboratoire || 'sans labo'}</span>
                  {' · '}<b className="text-[#172B4D]">{p.prix_cession != null ? `${fmt(p.prix_cession)} F` : '—'}</b>
                </span>
              </div>
            ))}
            {filtres.length > 300 && <p className="px-4 py-3 text-xs text-[#5B6B85] text-center">300 premiers sur {fmt(filtres.length)} — affinez la recherche.</p>}
          </div>
        </div>
      )}

      {/* Grossistes de référence */}
      <div className={`${card} p-4`}>
        <p className="text-sm font-bold text-[#172B4D] mb-2">Grossistes de référence</p>
        <div className="flex flex-wrap gap-2 mb-3">
          {grossistes.map(g => <span key={g.id} className="px-3 py-1.5 rounded-full bg-[#F0F2F5] text-xs font-semibold text-[#172B4D]">{g.nom}</span>)}
        </div>
        <div className="flex gap-2 max-w-md">
          <input className={champ} placeholder="Nouveau grossiste (ex. LABOREX MALI)" value={newGrossiste} onChange={e => setNewGrossiste(e.target.value)} />
          <button onClick={addGrossiste} className="bg-[#172B4D] text-white px-4 rounded-xl text-sm font-semibold">Ajouter</button>
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// À COMPLÉTER — clients et produits que le serveur n'a pas pu rattacher seul
// =============================================================================
function ACompleter({ onChange }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)
  const [choix, setChoix] = useState(null)        // { item, mode: 'autre' | 'nouvelle', q, resultats, ville, zone }
  const [pharmacies, setPharmacies] = useState([])

  const load = async () => {
    const { data, error } = await supabase.from('ventes_a_completer').select('*, grossistes_ref(nom)')
      .eq('statut', 'ouvert').order('quantite', { ascending: false })
    if (error) alert(error.message)
    setItems(data || []); onChange?.((data || []).length); setLoading(false)
  }
  useEffect(() => { load() }, [])

  const run = async (item, fn, args) => {
    setBusy(item.id)
    const { error } = await supabase.rpc(fn, { p_item: item.id, ...args })
    setBusy(null)
    if (error) { alert(error.message); return }
    setChoix(null); load()
  }

  const ouvrirAutre = async (item) => {
    if (item.type === 'client' && !pharmacies.length) {
      try { setPharmacies(await fetchAll(() => supabase.from('pharmacies').select('id, nom, nom_norm, ville, zone').order('nom'))) }
      catch (e) { alert(e.message) }
    }
    setChoix({ item, mode: 'autre', q: '', resultats: [] })
  }

  const chercher = async (q) => {
    setChoix(c => ({ ...c, q }))
    const n = normalize(q)
    if (n.length < 2) { setChoix(c => ({ ...c, resultats: [] })); return }
    if (choix.item.type === 'client') {
      setChoix(c => ({ ...c, resultats: pharmacies.filter(p => p.nom_norm.includes(n)).slice(0, 12) }))
    } else {
      const { data } = await supabase.from('catalogue_produits').select('designation, designation_norm, laboratoire, prix_cession')
        .ilike('designation_norm', `%${n}%`).limit(12)
      const vus = new Set()
      setChoix(c => ({ ...c, resultats: (data || []).filter(d => !vus.has(d.designation_norm) && vus.add(d.designation_norm)) }))
    }
  }

  if (loading) return <p className="text-[#087F5B] font-medium">Chargement…</p>

  if (!items.length) return (
    <div className={`${card} p-8 text-center`}>
      <i className="ti ti-circle-check text-3xl text-[#15803D]"></i>
      <p className="text-sm font-semibold text-[#172B4D] mt-2">Rien à compléter</p>
      <p className="text-xs text-[#5B6B85] mt-1">Tous les clients et produits des ventes importées sont reconnus.</p>
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-[#5B6B85]">
        Chaque réponse est mémorisée : les ventes en attente sont rattachées immédiatement, et ce nom sera reconnu seul aux prochains imports, pour toutes les agences.
      </p>
      {items.map(it => (
        <div key={it.id} className={`${card} p-4`}>
          <div className="flex items-start gap-3">
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0 ${it.type === 'client' ? 'bg-[#EDF3FE] text-[#2563EB]' : 'bg-[#FEF6E7] text-[#B45309]'}`}>
              <i className={`ti ${it.type === 'client' ? 'ti-building-store' : 'ti-pill'}`}></i>
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-[#5B6B85] uppercase tracking-wide">{it.type === 'client' ? 'Client inconnu' : 'Produit inconnu'} · {it.grossistes_ref?.nom}</p>
              <p className="text-sm font-bold text-[#172B4D] mt-0.5">{it.nom_origine}</p>
              <p className="text-xs text-[#5B6B85]">{fmt(it.occurrences)} ligne(s) · {fmt(it.quantite)} boîtes en attente</p>
              {it.suggestion && (
                <p className="text-sm text-[#172B4D] mt-2">
                  Suggestion : <b>{it.suggestion}</b> <span className="text-xs text-[#5B6B85]">· ressemblance {Math.round((it.score || 0) * 100)} %</span>
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            {it.suggestion && (
              <button disabled={busy === it.id}
                onClick={() => it.type === 'client'
                  ? run(it, 'mt_completer_client', { p_pharmacie: it.suggestion_id })
                  : run(it, 'mt_completer_produit', { p_catalogue_norm: it.suggestion })}
                className="bg-[#087F5B] text-white text-sm font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5 disabled:opacity-60">
                <i className="ti ti-check"></i>{it.type === 'client' ? "C'est la même pharmacie" : "C'est le même produit"}
              </button>
            )}
            <button onClick={() => ouvrirAutre(it)} className="bg-[#EDF3FE] text-[#2563EB] text-sm font-semibold px-3 py-2 rounded-xl">
              {it.type === 'client' ? 'Choisir une autre pharmacie' : 'Choisir un autre produit'}
            </button>
            {it.type === 'client' && (
              <button onClick={() => setChoix({ item: it, mode: 'nouvelle', ville: '', zone: '' })} className="bg-[#F0F2F5] text-[#172B4D] text-sm font-semibold px-3 py-2 rounded-xl">
                Nouvelle pharmacie
              </button>
            )}
          </div>

          {choix?.item.id === it.id && choix.mode === 'autre' && (
            <div className="mt-3 border-t border-[#F0F2F5] pt-3">
              <input autoFocus className={champ} placeholder={it.type === 'client' ? 'Rechercher une pharmacie…' : 'Rechercher dans les catalogues…'}
                value={choix.q} onChange={e => chercher(e.target.value)} />
              <div className="mt-2 flex flex-col gap-1">
                {choix.resultats.map(r => (
                  <button key={r.id || r.designation_norm}
                    onClick={() => it.type === 'client'
                      ? run(it, 'mt_completer_client', { p_pharmacie: r.id })
                      : run(it, 'mt_completer_produit', { p_catalogue_norm: r.designation_norm })}
                    className="text-left px-3 py-2 rounded-lg hover:bg-[#F4F7F9] text-sm flex justify-between gap-3">
                    <span className="text-[#172B4D] truncate">{r.nom || r.designation}</span>
                    <span className="text-xs text-[#5B6B85] whitespace-nowrap">{it.type === 'client' ? (r.zone || r.ville || '—') : `${r.laboratoire || '—'} · ${fmt(r.prix_cession)} F`}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {choix?.item.id === it.id && choix.mode === 'nouvelle' && (
            <div className="mt-3 border-t border-[#F0F2F5] pt-3 grid grid-cols-1 md:grid-cols-3 gap-2">
              <input className={champ} placeholder="Ville" value={choix.ville} onChange={e => setChoix(c => ({ ...c, ville: e.target.value }))} />
              <input className={champ} placeholder="Zone (ex. COMMUNE 4, SIKASSO)" value={choix.zone} onChange={e => setChoix(c => ({ ...c, zone: e.target.value }))} />
              <button disabled={busy === it.id}
                onClick={() => run(it, 'mt_completer_client', { p_nom: it.nom_origine, p_ville: choix.ville, p_zone: choix.zone })}
                className="bg-[#087F5B] text-white text-sm font-semibold py-2.5 rounded-xl disabled:opacity-60">Créer et rattacher</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}