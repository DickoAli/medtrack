import { useState, useEffect } from 'react'
import * as XLSX from 'xlsx'
import { supabase } from '../supabase'
import TableauVentes from './TableauVentes'
import Bilan from './Bilan'
import ZonesDelegues from './ZonesDelegues'
import VisitesVentes from './VisitesVentes'

// =============================================================================
// Ventes grossistes — Manager et Country Manager
// L'agence dépose l'export extranet tel quel (ex. STAT_LABO_CLIENT de CAMED).
// Le serveur l'enrichit (pharmacie, zone, labo, prix de cession) à partir des
// référentiels MedTrack, que l'agence ne voit jamais. Script SQL : lot 2.
// =============================================================================

const normalize = (s) => (s ?? '').toString()
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('fr-FR')
const MOIS = [['JANV', 1], ['JAN', 1], ['FEVR', 2], ['FEV', 2], ['MARS', 3], ['MAR', 3], ['AVR', 4], ['MAI', 5],
  ['JUIN', 6], ['JUIL', 7], ['AOUT', 8], ['AOU', 8], ['SEPT', 9], ['SEP', 9], ['OCT', 10], ['NOV', 11], ['DEC', 12]]
const NOMS_MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const libelleMois = (m) => { const [y, mm] = m.split('-'); return `${NOMS_MOIS[Number(mm) - 1]} ${y}` }

// En-tête de colonne -> « 2025-10 » si c'est un mois (« Oct.-25 », « juin-25 », date Excel), sinon null
function moisDeColonne(h) {
  if (typeof h === 'number' && h > 20000) {
    const d = XLSX.SSF.parse_date_code(h)
    return `${d.y}-${String(d.m).padStart(2, '0')}`
  }
  const m = normalize(h).match(/^([A-Z]+) ?(\d{2}|\d{4})$/)
  if (!m) return null
  const trouve = MOIS.find(([k]) => m[1].startsWith(k))
  if (!trouve) return null
  const an = m[2].length === 2 ? `20${m[2]}` : m[2]
  return `${an}-${String(trouve[1]).padStart(2, '0')}`
}

const toNumber = (v) => {
  if (typeof v === 'number') return v
  const s = (v ?? '').toString().replace(/[\s  ]/g, '').replace(',', '.').replace(/[^0-9.-]/g, '')
  return s === '' ? 0 : Number(s) || 0
}

// Lit un export « ventes par client » : une colonne Client, une colonne Désignation,
// une colonne par mois. Cherche la bonne feuille et la ligne d'en-tête.
async function lireExport(file) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  for (const nom of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[nom], { header: 1, defval: '', raw: true })
    for (let h = 0; h < Math.min(rows.length, 15); h++) {
      const cells = rows[h].map(c => normalize(c))
      const cClient = cells.findIndex(c => c === 'CLIENT' || c.startsWith('CLIENT'))
      const cProduit = cells.findIndex(c => /DESIGNATION|PRODUIT/.test(c))
      if (cClient < 0 || cProduit < 0) continue
      const cCode = cells.findIndex(c => /^(CIP|CODE)/.test(c))
      const colsMois = rows[h].map((c, i) => [i, moisDeColonne(c)]).filter(([, m]) => m)
      if (!colsMois.length) continue
      const lignes = []
      for (const r of rows.slice(h + 1)) {
        const client = (r[cClient] ?? '').toString().trim()
        const produit = (r[cProduit] ?? '').toString().trim()
        if (!client || !produit || /^TOTAL/.test(normalize(client))) continue
        for (const [i, mois] of colsMois) {
          const qte = toNumber(r[i])
          if (qte) lignes.push({ client, produit, code: cCode >= 0 ? String(r[cCode] ?? '') : null, mois, qte })
        }
      }
      return { feuille: nom, lignes, mois: [...new Set(colsMois.map(([, m]) => m))].sort() }
    }
  }
  return null
}

const card = 'bg-white rounded-2xl border border-[#E1E7EC]'

function Stat({ label, value, sub, tone = 'text-[#172B4D]' }) {
  return (
    <div className={`${card} p-3`}>
      <p className="text-xs text-[#5B6B85] font-semibold">{label}</p>
      <p className={`text-xl font-extrabold mt-0.5 ${tone}`}>{value}</p>
      {sub && <p className="text-[11px] text-[#5B6B85] mt-0.5">{sub}</p>}
    </div>
  )
}

export default function VentesGrossistes({ onBack, profile }) {
  const [grossistes, setGrossistes] = useState([])
  const [grossiste, setGrossiste] = useState('')
  const [historique, setHistorique] = useState([])
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [resultat, setResultat] = useState(null)
  const [onglet, setOnglet] = useState('tableau')

  const load = async () => {
    const [{ data: g }, { data: h, error }] = await Promise.all([
      supabase.from('wholesalers').select('id, nom').eq('agence_id', profile.agence_id).order('nom'),
      supabase.rpc('mt_etat_imports'),
    ])
    if (error) console.error(error)
    setGrossistes(g || [])
    setGrossiste(x => x || g?.[0]?.id || '')
    setHistorique(h || [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const ajouterCamed = async () => {
    const { error } = await supabase.from('wholesalers').insert({ agence_id: profile.agence_id, nom: 'CAMED SA' })
    if (error) { alert(error.message); return }
    load()
  }

  const analyser = async (file) => {
    setBusy(true); setResultat(null)
    try {
      const r = await lireExport(file)
      if (!r || !r.lignes.length) {
        alert('Fichier non reconnu. Il faut l\'export « ventes par client » de l\'extranet : une colonne Client, une colonne Désignation du produit et une colonne par mois.')
      } else {
        setPreview({
          fichier: file.name, ...r,
          quantite: r.lignes.reduce((s, l) => s + l.qte, 0),
          clients: new Set(r.lignes.map(l => normalize(l.client))).size,
          produits: new Set(r.lignes.map(l => normalize(l.produit))).size,
          dejaImportes: r.mois.filter(m => historique.some(h => (h.mois || []).includes(m))),
        })
      }
    } catch (e) { alert('Lecture impossible : ' + e.message) }
    setBusy(false)
  }

  const importer = async () => {
    if (!grossiste) { alert('Choisissez le grossiste.'); return }
    setBusy(true)
    const { data, error } = await supabase.rpc('mt_importer_ventes', {
      p_wholesaler: grossiste, p_fichier: preview.fichier, p_lignes: preview.lignes,
    })
    setBusy(false)
    if (error) { alert('Import impossible : ' + error.message); return }
    setResultat(data); setPreview(null); load()
  }

  if (loading) return (
    <div className="min-h-screen bg-[#F4F7F9] flex items-center justify-center"><p className="text-[#087F5B] font-medium">Chargement…</p></div>
  )

  return (
    <div className="min-h-screen bg-[#F4F7F9]">
      <div className="bg-[#172B4D] px-4 sm:px-6 py-3" style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}>
        <div className="max-w-[1100px] mx-auto flex items-center gap-2">
          <button onClick={onBack} aria-label="Retour" className="w-10 h-10 rounded-xl text-white hover:bg-white/10 flex items-center justify-center text-xl">
            <i className="ti ti-arrow-left"></i>
          </button>
          <div>
            <h1 className="text-white font-bold text-base leading-tight">Ventes grossistes</h1>
            <p className="text-[#9AA9C2] text-[11px] font-bold uppercase tracking-wide">Ventes par zone · {{ tableau: 'tableau de bord', bilan: 'bilan annuel', delegues: 'zones des délégués', visites: 'visites × ventes', imports: 'imports' }[onglet]}</p>
          </div>
        </div>
      </div>
      <div className="bg-white border-b border-[#E1E7EC]">
        <div className="max-w-[1100px] mx-auto px-2 sm:px-6 flex overflow-x-auto">
          {[['tableau', 'Tableau de bord', 'ti-chart-bar'], ['bilan', 'Bilan', 'ti-report-analytics'], ['visites', 'Visites × ventes', 'ti-chart-dots-3'], ['delegues', 'Délégués', 'ti-users'], ['imports', 'Imports', 'ti-upload']].map(([id, l, ic]) => (
            <button key={id} onClick={() => setOnglet(id)}
              className={`px-3 sm:px-4 py-3 text-sm font-semibold flex items-center gap-1.5 border-b-2 whitespace-nowrap ${onglet === id ? 'text-[#087F5B] border-[#087F5B]' : 'text-[#5B6B85] border-transparent'}`}>
              <i className={`ti ${ic} text-base`}></i>{l}
            </button>
          ))}
        </div>
      </div>

      {onglet === 'tableau' ? (
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-5 pb-12">
          <TableauVentes profile={profile} key={historique.length + (resultat?.import_id || '')} />
        </div>
      ) : onglet === 'visites' ? (
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-5 pb-12">
          <VisitesVentes />
        </div>
      ) : onglet === 'delegues' ? (
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-5 pb-12">
          <ZonesDelegues profile={profile} />
        </div>
      ) : onglet === 'bilan' ? (
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-5 pb-12">
          <Bilan profile={profile} key={historique.length + (resultat?.import_id || '')} />
        </div>
      ) : (

      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-5 flex flex-col gap-5 pb-12">
        {resultat && (
          <div className={`${card} p-4 border-l-4 ${resultat.lignes === resultat.lignes_completes ? 'border-l-[#087F5B]' : 'border-l-[#F59E0B]'}`}>
            <p className="font-bold text-[#172B4D] flex items-center gap-2">
              <i className="ti ti-circle-check text-[#087F5B] text-xl"></i>
              Import terminé : {(resultat.mois || []).map(libelleMois).join(', ')}
            </p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
              <Stat label="Boîtes vendues" value={fmt(resultat.quantite)} />
              <Stat label="Valeur (prix de cession)" value={`${fmt(resultat.valeur)} F`} />
              <Stat label="Lignes prêtes" value={`${fmt(resultat.lignes_completes)} / ${fmt(resultat.lignes)}`} tone="text-[#087F5B]" />
              <Stat label="En attente MedTrack" value={fmt(resultat.lignes - resultat.lignes_completes)}
                sub={`${resultat.clients_en_attente} client(s), ${resultat.produits_en_attente} produit(s)`}
                tone={resultat.lignes === resultat.lignes_completes ? 'text-[#172B4D]' : 'text-[#B45309]'} />
            </div>
            {resultat.lignes !== resultat.lignes_completes && (
              <p className="text-xs text-[#5B6B85] mt-3">
                Quelques clients ou produits ne sont pas encore connus de MedTrack. L'équipe MedTrack les complète : les ventes concernées seront ajoutées automatiquement, sans nouvel import.
              </p>
            )}
          </div>
        )}

        {grossistes.length === 0 ? (
          <div className={`${card} p-6 text-center`}>
            <p className="text-sm font-semibold text-[#172B4D]">Aucun grossiste n'est encore déclaré pour votre agence.</p>
            <button onClick={ajouterCamed} className="mt-3 bg-[#087F5B] text-white font-semibold px-4 py-2.5 rounded-xl text-sm">Ajouter CAMED SA</button>
          </div>
        ) : (
          <div className={`${card} p-4 flex flex-col gap-3`}>
            <p className="font-bold text-[#172B4D]">Importer un export de ventes</p>
            <div className="max-w-sm">
              <label className="text-xs font-semibold text-[#5B6B85] uppercase tracking-wide">Grossiste</label>
              <select value={grossiste} onChange={e => setGrossiste(e.target.value)}
                className="w-full mt-1 p-2.5 rounded-xl border border-[#E1E7EC] bg-white text-sm text-[#172B4D]">
                {grossistes.map(g => <option key={g.id} value={g.id}>{g.nom}</option>)}
              </select>
            </div>

            {preview ? (
              <div className="flex flex-col gap-3 border-t border-[#F0F2F5] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#172B4D]">Aperçu · {preview.fichier}</p>
                  <button onClick={() => setPreview(null)} className="text-sm text-[#5B6B85] font-semibold">Annuler</button>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Stat label="Mois" value={preview.mois.length} sub={`${libelleMois(preview.mois[0])} → ${libelleMois(preview.mois.at(-1))}`} />
                  <Stat label="Boîtes" value={fmt(preview.quantite)} />
                  <Stat label="Clients" value={fmt(preview.clients)} />
                  <Stat label="Produits" value={fmt(preview.produits)} />
                </div>
                {preview.dejaImportes.length > 0 && (
                  <div className="bg-[#FEF6E7] border border-[#F59E0B]/30 rounded-xl p-3 text-xs text-[#92400E]">
                    <b>{preview.dejaImportes.map(libelleMois).join(', ')}</b> déjà importé{preview.dejaImportes.length > 1 ? 's' : ''} : ces mois seront <b>remplacés</b> par ce fichier, sans doubler les ventes.
                  </div>
                )}
                <button onClick={importer} disabled={busy}
                  className="self-start bg-[#087F5B] text-white font-semibold px-5 py-3 rounded-xl text-sm flex items-center gap-2 disabled:opacity-60">
                  <i className={`ti ${busy ? 'ti-loader-2 animate-spin' : 'ti-upload'}`}></i>
                  {busy ? 'Import et enrichissement…' : `Importer ${fmt(preview.lignes.length)} lignes`}
                </button>
              </div>
            ) : (
              <label className={`block border-2 border-dashed border-[#C9D3DD] rounded-2xl p-5 text-center ${busy ? 'opacity-60' : 'cursor-pointer hover:border-[#087F5B]'}`}>
                <i className="ti ti-file-spreadsheet text-3xl text-[#087F5B]"></i>
                <p className="text-sm font-semibold text-[#172B4D] mt-1">{busy ? 'Lecture du fichier…' : 'Déposer l\'export « ventes par client »'}</p>
                <p className="text-xs text-[#5B6B85] mt-0.5">Fichier CSV ou Excel tel que téléchargé depuis l'extranet du grossiste</p>
                <input type="file" accept=".csv,.xlsx,.xls" className="hidden" disabled={busy}
                  onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) analyser(f) }} />
              </label>
            )}
          </div>
        )}

        <div>
          <p className="text-xs font-bold text-[#5B6B85] uppercase tracking-wider mb-3">Imports</p>
          {historique.length === 0 ? (
            <div className={`${card} p-6 text-center text-sm text-[#5B6B85]`}>Aucun import pour l'instant.</div>
          ) : (
            <div className={`${card} divide-y divide-[#F0F2F5] overflow-hidden`}>
              {historique.map(h => (
                <div key={h.import_id} className="px-4 py-3 flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-[#EAF6F1] text-[#087F5B] flex items-center justify-center text-xl flex-shrink-0"><i className="ti ti-file-check"></i></span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-[#172B4D] truncate">{h.grossiste} · {(h.mois || []).map(libelleMois).join(', ')}</p>
                    <p className="text-xs text-[#5B6B85] truncate">
                      {h.fichier || 'Fichier'} · importé le {new Date(h.importe_le).toLocaleDateString('fr-FR')} · {fmt(h.quantite)} boîtes
                    </p>
                  </div>
                  {Number(h.lignes_en_attente) > 0 ? (
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#FEF3E2] text-[#B45309] whitespace-nowrap">{fmt(h.lignes_en_attente)} en attente</span>
                  ) : (
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#E7F5EF] text-[#087F5B]">Complet</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  )
}