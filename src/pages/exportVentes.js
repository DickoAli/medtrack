// Exports Excel mis en forme des ventes grossistes :
//  - exporterVentes : export du tableau de bord (un mois ou une année)
//  - exporterBilan  : bilan annuel
// ExcelJS est chargé à la demande : il n'alourdit pas le premier affichage.
import { NOMS_MOIS, MOIS_COURT as COURT, grouper, fmt } from './ventesCalculs'

const VERT = 'FF087F5B', MARINE = 'FF172B4D', VERT_CLAIR = 'FFE6F4EE', GRIS = 'FFF4F6F8', BORD = 'FFD5DCE3'
const ORANGE_CLAIR = 'FFFEF3E2', GRIS_FONCE = 'FFE9EDF1'
// Nombres entiers séparés par des espaces (13 181 539), quel que soit le réglage régional d'Excel
const NB = '[>=1000000]#" "###" "##0;[>=1000]#" "##0;0'
const PCT = '0%;-0%;"-"'
const EVO = '+0%;-0%;0%'
const F = { name: 'Arial', size: 10 }
const PAYSAGE = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }

const slug = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')
const somme = (list, k) => list.reduce((s, r) => s + Number(r[k] || 0), 0)
const libCourt = (m) => `${COURT[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`

export function nomFichier({ labo, agence, mois, annee }) {
  const per = mois === 'annee' ? String(annee) : `${NOMS_MOIS[Number(mois.slice(5)) - 1].toLowerCase()}_${mois.slice(0, 4)}`
  return `Ventes_${slug(labo || agence || 'agence')}_${slug(per)}.xlsx`
}
export const nomFichierBilan = ({ labo, agence, annee }) => `Bilan_${slug(labo || agence || 'agence')}_${annee}.xlsx`

// ---------- Mise en forme ----------
function entete(ws, titre, sousTitre, largeur) {
  ws.mergeCells(1, 1, 1, largeur); ws.mergeCells(2, 1, 2, largeur)
  const t = ws.getCell(1, 1); t.value = titre; t.font = { ...F, size: 14, bold: true, color: { argb: MARINE } }
  const s = ws.getCell(2, 1); s.value = sousTitre; s.font = { ...F, size: 9, color: { argb: 'FF5B6B85' } }
  ws.getRow(1).height = 22
}
const styleEntete = (c) => {
  c.font = { ...F, bold: true, color: { argb: 'FFFFFFFF' } }
  c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MARINE } }
  c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
  c.border = { top: { style: 'thin', color: { argb: BORD } }, bottom: { style: 'thin', color: { argb: BORD } }, left: { style: 'thin', color: { argb: BORD } }, right: { style: 'thin', color: { argb: BORD } } }
}
const styleLigne = (row, { gras = false, fond = null, blanc = false } = {}) => {
  row.eachCell({ includeEmpty: true }, (c, i) => {
    c.font = { ...F, bold: gras, color: { argb: blanc ? 'FFFFFFFF' : 'FF172B4D' } }
    if (fond) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fond } }
    c.border = { bottom: { style: 'hair', color: { argb: BORD } } }
    if (i > 1 && typeof c.value === 'number') c.numFmt = NB
  })
}
const titreBloc = (ws, r, texte, largeur) => {
  ws.mergeCells(r, 1, r, largeur)
  const c = ws.getCell(r, 1); c.value = texte
  c.font = { ...F, size: 11, bold: true, color: { argb: VERT } }
}
// Écrit des tableaux les uns sous les autres dans une feuille ; renvoie la fonction d'ajout
function empileur(ws, depart = 4) {
  let r = depart
  const tableau = (titre, cols, lignes, fmts = [], { total = null, centrer = true } = {}) => {
    titreBloc(ws, r, titre, cols.length); r++
    const h = ws.getRow(r); cols.forEach((t, i) => { h.getCell(i + 1).value = t; styleEntete(h.getCell(i + 1)) }); r++
    lignes.forEach((l, n) => {
      const row = ws.getRow(r++); l.forEach((v, i) => { row.getCell(i + 1).value = v })
      styleLigne(row, { fond: n % 2 ? GRIS : null })
      fmts.forEach((f, i) => { if (f) row.getCell(i + 1).numFmt = f })
      if (centrer) row.getCell(1).alignment = { horizontal: 'center' }
    })
    if (total) {
      const row = ws.getRow(r++); total.forEach((v, i) => { row.getCell(i + 1).value = v })
      styleLigne(row, { gras: true, fond: MARINE, blanc: true })
      fmts.forEach((f, i) => { if (f) row.getCell(i + 1).numFmt = f })
    }
    r++
  }
  tableau.ligne = () => r
  tableau.sauter = (n) => { r += n }
  return tableau
}

// ---------- Feuilles réutilisables ----------
function feuilleSynthese(wb, { titre, sous, tcd }) {
  const zones = tcd.zones, larg = 1 + zones.length * 2 + 2
  const ws = wb.addWorksheet('Synthèse par ville', { views: [{ state: 'frozen', xSplit: 1, ySplit: 5 }] })
  entete(ws, titre, sous, Math.min(larg, 12))
  const r1 = ws.getRow(4), r2 = ws.getRow(5)
  ws.mergeCells(4, 1, 5, 1); r1.getCell(1).value = 'Laboratoire / Produit'
  ;[...zones, 'TOTAL'].forEach((z, i) => {
    const c = 2 + i * 2
    ws.mergeCells(4, c, 4, c + 1); r1.getCell(c).value = z
    r2.getCell(c).value = 'Qté'; r2.getCell(c + 1).value = 'Valeur (F)'
  })
  for (let c = 1; c <= larg; c++) { styleEntete(r1.getCell(c)); styleEntete(r2.getCell(c)) }
  r1.height = 30
  const vals = (nom, x) => [nom, ...zones.flatMap(z => [x.zones[z]?.q || null, Math.round(x.zones[z]?.v || 0) || null]), x.q, Math.round(x.v)]
  tcd.labs.forEach(([l, L]) => {
    styleLigne(ws.addRow(vals(l, L)), { gras: true, fond: VERT_CLAIR })
    Object.entries(L.produits).sort((a, b) => b[1].q - a[1].q).forEach(([p, P]) => {
      const row = ws.addRow(vals(p, P)); styleLigne(row); row.getCell(1).alignment = { indent: 2 }
    })
  })
  styleLigne(ws.addRow(vals('TOTAL GÉNÉRAL', tcd.total)), { gras: true, fond: MARINE, blanc: true })
  ws.getColumn(1).width = 44
  for (let c = 2; c <= larg; c++) ws.getColumn(c).width = c % 2 === 0 ? 8 : 12
  ws.eachRow((row, n) => { if (n > 5) [larg - 1, larg].forEach(c => { row.getCell(c).font = { ...row.getCell(c).font, bold: true } }) })
  ws.pageSetup = PAYSAGE
}

function feuilleEvolution(wb, { titre, sous, lignesAnnee, labo, metrique, moisListe }) {
  const ws = wb.addWorksheet('Évolution', { views: [{ state: 'frozen', xSplit: 1 }] })
  moisListe = moisListe || [...new Set(lignesAnnee.map(r => r.mois))].sort()
  const cleLigne = labo ? 'produit' : 'laboratoire'
  const larg = moisListe.length + 2
  entete(ws, titre, sous, Math.min(larg, 12))
  let r = 4
  const bloc = (titreB, k) => {
    titreBloc(ws, r, titreB, larg); r++
    const h = ws.getRow(r)
    ;[labo ? 'Produit' : 'Laboratoire', ...moisListe.map(libCourt), 'Total'].forEach((t, i) => { h.getCell(i + 1).value = t; styleEntete(h.getCell(i + 1)) })
    r++
    const m = {}
    lignesAnnee.forEach(x => { const o = (m[x[cleLigne]] ||= {}); o[x.mois] = (o[x.mois] || 0) + Number(x[k]) })
    const lignes = Object.entries(m).map(([n, o]) => [n, moisListe.map(mm => Math.round(o[mm] || 0))])
      .sort((a, b) => b[1].reduce((s, x) => s + x, 0) - a[1].reduce((s, x) => s + x, 0))
    lignes.forEach(([n, vs], i) => {
      const row = ws.getRow(r++); row.getCell(1).value = n
      vs.forEach((v, j) => { row.getCell(j + 2).value = v || null })
      row.getCell(larg).value = vs.reduce((s, x) => s + x, 0)
      styleLigne(row, { fond: i % 2 ? GRIS : null }); row.getCell(larg).font = { ...F, bold: true }
    })
    const tot = ws.getRow(r++); tot.getCell(1).value = 'TOTAL'
    moisListe.forEach((_, j) => { tot.getCell(j + 2).value = lignes.reduce((s, l) => s + l[1][j], 0) })
    tot.getCell(larg).value = lignes.reduce((s, l) => s + l[1].reduce((a, b) => a + b, 0), 0)
    styleLigne(tot, { gras: true, fond: MARINE, blanc: true })
    r++
  }
  const Q = ['Quantités (boîtes)', 'quantite'], V = ['Valeur (F, prix de cession)', 'valeur']
  if (metrique === 'qte') { bloc(...Q); bloc(...V) } else { bloc(...V); bloc(...Q) }
  ws.getColumn(1).width = 40
  for (let c = 2; c <= larg; c++) ws.getColumn(c).width = c === larg ? 13 : 11
  ws.pageSetup = PAYSAGE
}

async function nouveauClasseur() {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = 'MedTrack'; wb.created = new Date()
  return wb
}
async function telecharger(wb, nom) {
  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a'); a.href = url; a.download = nom
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

// =============================================================================
// Export du tableau de bord
// =============================================================================
export async function exporterVentes(o) {
  const { agence, labo, periodeLib, mois, annee, metrique, courant, precedent, rowsAnnee, detail, tcd } = o
  const wb = await nouveauClasseur()
  const maj = new Date().toLocaleDateString('fr-FR')
  const sous = `${agence || 'Agence'} · ${labo ? 'Laboratoire ' + labo : 'Tous les laboratoires'} · ${periodeLib} · mis à jour le ${maj} · valeur au prix de cession`
  const critere = metrique === 'qte' ? 'classé par quantité' : 'classé par valeur'

  // 1. Synthèse par ville
  feuilleSynthese(wb, { titre: `Ventes par ville — ${labo || 'tous laboratoires'} — ${periodeLib}`, sous, tcd })

  // 2. Par pharmacie
  if (detail) {
    const ws = wb.addWorksheet('Par pharmacie', { views: [{ state: 'frozen', ySplit: 4 }] })
    entete(ws, `Ventes par pharmacie — ${labo || 'tous laboratoires'} — ${periodeLib}`, sous, 9)
    const cols = ['Mois', 'Laboratoire', 'Produit', 'Pharmacie', 'Ville', 'Zone', 'Quantité', 'Prix de cession (F)', 'Valeur (F)']
    const h = ws.getRow(4); cols.forEach((t, i) => { h.getCell(i + 1).value = t; styleEntete(h.getCell(i + 1)) })
    const lignes = [...detail].sort((a, b) => a.laboratoire.localeCompare(b.laboratoire) || a.produit.localeCompare(b.produit) || b.quantite - a.quantite)
    lignes.forEach(r => {
      const row = ws.addRow([`${COURT[Number(r.mois.slice(5)) - 1]} ${r.mois.slice(0, 4)}`, r.laboratoire, r.produit, r.pharmacie, r.ville || '', r.zone,
        Number(r.quantite), r.prix_cession == null ? null : Math.round(Number(r.prix_cession)), Math.round(Number(r.valeur))])
      row.font = F
      ;[7, 8, 9].forEach(c => { row.getCell(c).numFmt = NB })
    })
    const fin = 4 + lignes.length
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: fin, column: 9 } }
    // Total qui suit les filtres (SOUS.TOTAL)
    const t = ws.getRow(fin + 2)
    t.getCell(6).value = 'Total (lignes filtrées)'
    t.getCell(7).value = { formula: `SUBTOTAL(9,G5:G${fin})`, result: somme(lignes, 'quantite') }
    t.getCell(9).value = { formula: `SUBTOTAL(9,I5:I${fin})`, result: Math.round(somme(lignes, 'valeur')) }
    styleLigne(t, { gras: true, fond: VERT_CLAIR })
    ;[9, 22, 40, 32, 16, 14, 10, 13, 13].forEach((w, i) => { ws.getColumn(i + 1).width = w })
    ws.pageSetup = PAYSAGE
  }

  // 3. Classements
  {
    const ws = wb.addWorksheet('Classements')
    entete(ws, `Classements — ${periodeLib}`, sous + ` · ${critere}`, 7)
    const totQ = somme(courant, 'quantite'), totV = somme(courant, 'valeur')
    const tri = (m) => Object.entries(m).sort((a, b) => (metrique === 'qte' ? b[1].q - a[1].q : b[1].v - a[1].v))
    const part = (x) => (metrique === 'qte' ? (totQ ? x.q / totQ : 0) : (totV ? x.v / totV : 0))
    const tableau = empileur(ws)
    tableau('Top 10 des produits', ['Rang', 'Produit', 'Laboratoire', 'Quantité', 'Valeur (F)', 'Part'],
      tri(grouper(courant, 'produit')).slice(0, 10).map(([p, x], i) => [i + 1, p, x.labo, x.q, Math.round(x.v), part(x)]), [null, null, null, NB, NB, PCT])
    if (!labo) {
      const avant = grouper(precedent, 'laboratoire')
      const evo = (l, x) => {
        const p = avant[l]; if (!precedent.length || !p) return null
        const a = metrique === 'qte' ? p.q : p.v, b = metrique === 'qte' ? x.q : x.v
        return a > 0 ? (b - a) / a : null
      }
      tableau(`Laboratoires${precedent.length ? ' · évolution sur le mois précédent' : ''}`,
        ['Rang', 'Laboratoire', 'Quantité', 'Valeur (F)', 'Part', 'Évolution'],
        tri(grouper(courant, 'laboratoire')).map(([l, x], i) => [i + 1, l, x.q, Math.round(x.v), part(x), evo(l, x) ?? '—']),
        [null, null, NB, NB, PCT, EVO])
    }
    const nbPharma = {}
    ;(detail || []).forEach(d => { (nbPharma[d.zone] ||= new Set()).add(d.pharmacie) })
    tableau('Zones', ['Rang', 'Zone', 'Quantité', 'Valeur (F)', 'Part', 'Pharmacies'],
      tri(grouper(courant, 'zone')).map(([z, x], i) => [i + 1, z, x.q, Math.round(x.v), part(x), nbPharma[z]?.size || 0]),
      [null, null, NB, NB, PCT, NB])
    ;[7, 46, 22, 12, 14, 10, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w })
    ws.pageSetup = PAYSAGE
  }

  // 4. Évolution mois par mois
  feuilleEvolution(wb, { titre: `Évolution mois par mois — ${labo || 'par laboratoire'} — ${annee}`,
    sous: sous.replace(periodeLib, `année ${annee}`), lignesAnnee: rowsAnnee, labo, metrique })

  await telecharger(wb, nomFichier({ labo, agence, mois, annee }))
}

// =============================================================================
// Bilan annuel
// =============================================================================
// b : objet calculé par l'onglet Bilan (voir Bilan.jsx > calculerBilan)
export async function exporterBilan(b) {
  const { agence, labo, annee, metrique } = b
  const wb = await nouveauClasseur()
  const maj = new Date().toLocaleDateString('fr-FR')
  const statut = b.complet ? 'bilan complet (12 mois)' : `bilan provisoire (${b.nbMois} mois sur 12)`
  const sous = `${agence || 'Agence'} · ${labo ? 'Laboratoire ' + labo : 'Tous les laboratoires'} · année ${annee} · ${statut} · mis à jour le ${maj} · valeur au prix de cession`
  const critere = metrique === 'qte' ? 'classé par quantité' : 'classé par valeur'

  // 1. Bilan : l'année en un coup d'œil
  {
    const ws = wb.addWorksheet('Bilan', { views: [{ showGridLines: false }] })
    entete(ws, `Bilan ${annee} — ${labo || 'tous laboratoires'}${b.complet ? '' : ' (provisoire)'}`, sous, 6)
    const tableau = empileur(ws)
    // Chiffres clés
    const cles = [
      ['Boîtes vendues', b.total.q, NB],
      ['Valeur au prix de cession (F)', Math.round(b.total.v), NB],
      ['Mois importés', `${b.nbMois} sur 12`, null],
      ['Meilleur mois', b.meilleur ? `${NOMS_MOIS[Number(b.meilleur.mois.slice(5)) - 1]} — ${fmt(b.meilleur.q)} boîtes` : '—', null],
      ['Mois le plus faible', b.faible ? `${NOMS_MOIS[Number(b.faible.mois.slice(5)) - 1]} — ${fmt(b.faible.q)} boîtes` : '—', null],
      ['Pharmacies clientes', b.pharmacies.length, NB],
    ]
    if (b.nouvellesConnues) cles.push(['dont nouvelles cette année', b.nouvelles.length, NB])
    tableau('Chiffres clés', ['Indicateur', 'Valeur'], cles.map(([l, v]) => [l, v]), [null, NB], { centrer: false })
    // Comparaison avec l'année précédente, sur les mêmes mois
    if (b.compare) {
      const c = b.compare
      tableau(`Comparaison avec ${annee - 1} · sur les ${c.mois.length} mois présents les deux années (${c.mois.map(m => COURT[Number(m) - 1]).join(', ')})`,
        ['', String(annee - 1), String(annee), 'Évolution'],
        [['Boîtes', c.avant.q, c.apres.q, c.avant.q ? (c.apres.q - c.avant.q) / c.avant.q : '—'],
         ['Valeur (F)', Math.round(c.avant.v), Math.round(c.apres.v), c.avant.v ? (c.apres.v - c.avant.v) / c.avant.v : '—']],
        [null, NB, NB, EVO], { centrer: false })
    } else {
      titreBloc(ws, tableau.ligne(), `Comparaison avec ${annee - 1} : pas de ventes ${annee - 1} importées pour les mêmes mois.`, 6); tableau.sauter(2)
    }
    // Les 12 mois
    const etat = { ok: 'Importé', faible: 'Anormalement bas · à vérifier', manquant: 'Manquant' }
    const debut = tableau.ligne()
    tableau('Les 12 mois de l\'année', ['Mois', 'État', 'Boîtes', 'Valeur (F)'],
      b.mois12.map(m => [NOMS_MOIS[Number(m.mois.slice(5)) - 1], etat[m.etat], m.etat === 'manquant' ? null : m.q, m.etat === 'manquant' ? null : Math.round(m.v)]),
      [null, null, NB, NB], { centrer: false, total: ['TOTAL', '', b.total.q, Math.round(b.total.v)] })
    b.mois12.forEach((m, i) => {
      if (m.etat === 'ok') return
      const row = ws.getRow(debut + 2 + i)
      ;[1, 2, 3, 4].forEach(c => { row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: m.etat === 'faible' ? ORANGE_CLAIR : GRIS_FONCE } } })
    })
    ;[34, 30, 14, 16, 12, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w })
    ws.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
  }

  // 2. Synthèse par ville de l'année
  feuilleSynthese(wb, { titre: `Ventes par ville — ${labo || 'tous laboratoires'} — année ${annee}`, sous, tcd: b.tcd })

  // 3. Classements de l'année
  {
    const ws = wb.addWorksheet('Classements')
    entete(ws, `Classements ${annee}`, sous + ` · ${critere}`, 7)
    const part = (x) => (metrique === 'qte' ? (b.total.q ? x.q / b.total.q : 0) : (b.total.v ? x.v / b.total.v : 0))
    const tableau = empileur(ws)
    tableau('Top 10 des produits', ['Rang', 'Produit', 'Laboratoire', 'Quantité', 'Valeur (F)', 'Part'],
      b.produits.slice(0, 10).map(([p, x], i) => [i + 1, p, x.labo, x.q, Math.round(x.v), part(x)]), [null, null, null, NB, NB, PCT])
    if (!labo) tableau('Laboratoires', ['Rang', 'Laboratoire', 'Quantité', 'Valeur (F)', 'Part'],
      b.labos.map(([l, x], i) => [i + 1, l, x.q, Math.round(x.v), part(x)]), [null, null, NB, NB, PCT])
    tableau('Villes', ['Rang', 'Zone', 'Quantité', 'Valeur (F)', 'Part', 'Pharmacies'],
      b.zones.map(([z, x], i) => [i + 1, z, x.q, Math.round(x.v), part(x), b.parZone[z]?.n || 0]), [null, null, NB, NB, PCT, NB])
    ;[7, 46, 22, 12, 14, 10, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w })
    ws.pageSetup = PAYSAGE
  }

  // 4. 1er semestre contre 2e semestre
  {
    const ws = wb.addWorksheet('Semestres')
    const nom = labo ? 'Produit' : 'Laboratoire'
    entete(ws, `1er semestre contre 2e semestre ${annee} — par ${nom.toLowerCase()}`, sous, 8)
    const tableau = empileur(ws)
    const note = `S1 : ${b.nbMoisS1} mois importés sur 6 · S2 : ${b.nbMoisS2} mois importés sur 6`
    tableau(note, [nom, 'S1 boîtes', 'S1 valeur (F)', 'S2 boîtes', 'S2 valeur (F)', 'Évolution', tendanceTitre(metrique)],
      b.semestres.map(s => [s.nom, s.s1.q, Math.round(s.s1.v), s.s2.q, Math.round(s.s2.v), s.evo ?? '—', s.tendance]),
      [null, NB, NB, NB, NB, EVO, null], { centrer: false,
        total: ['TOTAL', b.semTotal.s1.q, Math.round(b.semTotal.s1.v), b.semTotal.s2.q, Math.round(b.semTotal.s2.v), b.semTotal.evo ?? '—', ''] })
    ;[44, 11, 14, 11, 14, 11, 14].forEach((w, i) => { ws.getColumn(i + 1).width = w })
    ws.pageSetup = PAYSAGE
  }

  // 5. Pharmacies par ville
  {
    const ws = wb.addWorksheet('Pharmacies', { views: [{ state: 'frozen', ySplit: 0 }] })
    entete(ws, `Pharmacies clientes ${annee} — par ville`, sous, 7)
    const tableau = empileur(ws)
    const cols = b.nouvellesConnues ? ['Zone', 'Pharmacies', 'dont nouvelles', 'Boîtes', 'Valeur (F)'] : ['Zone', 'Pharmacies', 'Boîtes', 'Valeur (F)']
    const lignes = b.zonesPharma.map(([z, x]) => b.nouvellesConnues ? [z, x.n, x.nouv, x.q, Math.round(x.v)] : [z, x.n, x.q, Math.round(x.v)])
    const zq = b.zonesPharma.reduce((t, [, x]) => t + x.q, 0), zv = Math.round(b.zonesPharma.reduce((t, [, x]) => t + x.v, 0))
    const tot = b.nouvellesConnues ? ['TOTAL', b.pharmacies.length, b.nouvelles.length, zq, zv] : ['TOTAL', b.pharmacies.length, zq, zv]
    tableau('Résumé par ville', cols, lignes, cols.map((_, i) => (i ? NB : null)), { centrer: false, total: tot })
    if (!b.nouvellesConnues) { titreBloc(ws, tableau.ligne(), `Les nouvelles pharmacies seront repérées dès que des ventes antérieures à ${annee} seront importées.`, 7); tableau.sauter(2) }
    // Liste complète, filtrable
    const h0 = tableau.ligne()
    titreBloc(ws, h0, 'Liste des pharmacies', 7)
    const h = ws.getRow(h0 + 1)
    const colsL = ['Pharmacie', 'Ville', 'Zone', 'Premier achat', 'Nouvelle', 'Boîtes', 'Valeur (F)']
    colsL.forEach((t, i) => { h.getCell(i + 1).value = t; styleEntete(h.getCell(i + 1)) })
    let r = h0 + 2
    b.pharmacies.forEach(p => {
      const row = ws.getRow(r++)
      ;[p.pharmacie, p.ville || '', p.zone, libCourt(p.premier_mois), b.nouvellesConnues ? (p.nouvelle ? 'Oui' : '') : '—', Number(p.quantite), Math.round(Number(p.valeur))]
        .forEach((v, i) => { row.getCell(i + 1).value = v })
      styleLigne(row, { fond: p.nouvelle && b.nouvellesConnues ? VERT_CLAIR : null })
    })
    ws.autoFilter = { from: { row: h0 + 1, column: 1 }, to: { row: r - 1, column: 7 } }
    ;[36, 18, 16, 14, 14, 11, 14].forEach((w, i) => { ws.getColumn(i + 1).width = w })
    ws.pageSetup = PAYSAGE
  }

  // 6. Évolution mois par mois (les 12 mois, même manquants)
  feuilleEvolution(wb, { titre: `Évolution mois par mois — ${labo || 'par laboratoire'} — ${annee}`, sous,
    lignesAnnee: b.lignes, labo, metrique, moisListe: b.mois12.map(m => m.mois) })

  await telecharger(wb, nomFichierBilan({ labo, agence, annee }))
}
const tendanceTitre = () => 'Tendance'