// Export Excel mis en forme des ventes grossistes (4 feuilles).
// ExcelJS est chargé à la demande : il n'alourdit pas le premier affichage.

const VERT = 'FF087F5B', MARINE = 'FF172B4D', VERT_CLAIR = 'FFE6F4EE', GRIS = 'FFF4F6F8', BORD = 'FFD5DCE3'
const NOMS_MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
const COURT = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.']
// Nombres entiers séparés par des espaces (13 181 539), quel que soit le réglage régional d'Excel
const NB = '[>=1000000]#" "###" "##0;[>=1000]#" "##0;0'
const PCT = '0%;-0%;"-"'
const F = { name: 'Arial', size: 10 }

const slug = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')
const somme = (list, k) => list.reduce((s, r) => s + Number(r[k] || 0), 0)

export function nomFichier({ labo, agence, mois, annee }) {
  const per = mois === 'annee' ? String(annee) : `${NOMS_MOIS[Number(mois.slice(5)) - 1].toLowerCase()}_${mois.slice(0, 4)}`
  return `Ventes_${slug(labo || agence || 'agence')}_${slug(per)}.xlsx`
}

// En-tête commun : titre, période, date de mise à jour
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

export async function exporterVentes(o) {
  const { agence, labo, periodeLib, mois, annee, metrique, courant, precedent, rowsAnnee, detail, tcd } = o
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = 'MedTrack'; wb.created = new Date()
  const maj = new Date().toLocaleDateString('fr-FR')
  const sous = `${agence || 'Agence'} · ${labo ? 'Laboratoire ' + labo : 'Tous les laboratoires'} · ${periodeLib} · mis à jour le ${maj} · valeur au prix de cession`
  const critere = metrique === 'qte' ? 'classé par quantité' : 'classé par valeur'

  // ---------- 1. Synthèse par ville ----------
  {
    const zones = tcd.zones, larg = 1 + zones.length * 2 + 2
    const ws = wb.addWorksheet('Synthèse par ville', { views: [{ state: 'frozen', xSplit: 1, ySplit: 5 }] })
    entete(ws, `Ventes par ville — ${labo || 'tous laboratoires'} — ${periodeLib}`, sous, Math.min(larg, 12))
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
    // Colonnes TOTAL en gras
    ws.eachRow((row, n) => { if (n > 5) [larg - 1, larg].forEach(c => { row.getCell(c).font = { ...row.getCell(c).font, bold: true } }) })
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
  }

  // ---------- 2. Par pharmacie ----------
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
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
  }

  // ---------- 3. Classements ----------
  {
    const ws = wb.addWorksheet('Classements')
    entete(ws, `Classements — ${periodeLib}`, sous + ` · ${critere}`, 7)
    const totQ = somme(courant, 'quantite'), totV = somme(courant, 'valeur')
    const grouper = (list, k) => {
      const m = {}
      list.forEach(r => { const x = (m[r[k]] ||= { q: 0, v: 0, labo: r.laboratoire }); x.q += Number(r.quantite); x.v += Number(r.valeur) })
      return m
    }
    const tri = (m) => Object.entries(m).sort((a, b) => (metrique === 'qte' ? b[1].q - a[1].q : b[1].v - a[1].v))
    const part = (x) => (metrique === 'qte' ? (totQ ? x.q / totQ : 0) : (totV ? x.v / totV : 0))
    let r = 4
    const tableau = (titre, cols, lignes, fmts) => {
      titreBloc(ws, r, titre, cols.length); r++
      const h = ws.getRow(r); cols.forEach((t, i) => { h.getCell(i + 1).value = t; styleEntete(h.getCell(i + 1)) }); r++
      lignes.forEach((l, n) => {
        const row = ws.getRow(r++); l.forEach((v, i) => { row.getCell(i + 1).value = v })
        styleLigne(row, { fond: n % 2 ? GRIS : null })
        fmts.forEach((f, i) => { if (f) row.getCell(i + 1).numFmt = f })
        row.getCell(1).alignment = { horizontal: 'center' }
      })
      r++
    }
    // Top 10 produits
    const prods = tri(grouper(courant, 'produit')).slice(0, 10)
    tableau('Top 10 des produits', ['Rang', 'Produit', 'Laboratoire', 'Quantité', 'Valeur (F)', 'Part'],
      prods.map(([p, x], i) => [i + 1, p, x.labo, x.q, Math.round(x.v), part(x)]), [null, null, null, NB, NB, PCT])
    // Laboratoires, avec évolution sur le mois précédent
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
        [null, null, NB, NB, PCT, '+0%;-0%;0%'])
    }
    // Zones, avec le nombre de pharmacies clientes
    const nbPharma = {}
    ;(detail || []).forEach(d => { (nbPharma[d.zone] ||= new Set()).add(d.pharmacie) })
    tableau('Zones', ['Rang', 'Zone', 'Quantité', 'Valeur (F)', 'Part', 'Pharmacies'],
      tri(grouper(courant, 'zone')).map(([z, x], i) => [i + 1, z, x.q, Math.round(x.v), part(x), nbPharma[z]?.size || 0]),
      [null, null, NB, NB, PCT, NB])
    ;[7, 46, 22, 12, 14, 10, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w })
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
  }

  // ---------- 4. Évolution mois par mois ----------
  {
    const ws = wb.addWorksheet('Évolution', { views: [{ state: 'frozen', xSplit: 1 }] })
    const moisListe = [...new Set(rowsAnnee.map(r => r.mois))].sort()
    const cleLigne = labo ? 'produit' : 'laboratoire'
    const larg = moisListe.length + 2
    entete(ws, `Évolution mois par mois — ${labo || 'par laboratoire'} — ${annee}`, sous.replace(periodeLib, `année ${annee}`), Math.min(larg, 12))
    let r = 4
    const bloc = (titre, k) => {
      titreBloc(ws, r, titre, larg); r++
      const h = ws.getRow(r)
      ;[labo ? 'Produit' : 'Laboratoire', ...moisListe.map(m => `${COURT[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`), 'Total'].forEach((t, i) => { h.getCell(i + 1).value = t; styleEntete(h.getCell(i + 1)) })
      r++
      const m = {}
      rowsAnnee.forEach(x => { const o = (m[x[cleLigne]] ||= {}); o[x.mois] = (o[x.mois] || 0) + Number(x[k]) })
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
    const premier = metrique === 'qte' ? ['Quantités (boîtes)', 'quantite'] : ['Valeur (F, prix de cession)', 'valeur']
    const second = metrique === 'qte' ? ['Valeur (F, prix de cession)', 'valeur'] : ['Quantités (boîtes)', 'quantite']
    bloc(...premier); bloc(...second)
    ws.getColumn(1).width = 40
    for (let c = 2; c <= larg; c++) ws.getColumn(c).width = c === larg ? 13 : 11
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }
  }

  // ---------- Téléchargement ----------
  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a'); a.href = url; a.download = nomFichier({ labo, agence, mois, annee })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}