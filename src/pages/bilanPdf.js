// Bilan annuel en PDF (A4), prêt à imprimer ou à envoyer aux laboratoires.
// jsPDF est chargé à la demande : il n'alourdit pas le premier affichage.
import { NOMS_MOIS, MOIS_COURT, fmt } from './ventesCalculs'
import { nomFichierBilan } from './exportVentes'

const MARINE = [23, 43, 77], VERT = [8, 127, 91], VERT_CLAIR = [230, 244, 238], GRIS = [91, 107, 133]
const ORANGE = [180, 83, 9], FOND = [244, 246, 248]
const pctTxt = (x) => (x === null || x === undefined ? '—' : `${x >= 0 ? '+' : ''}${Math.round(x * 100)} %`)
const F = (n) => `${fmt(n)} F`

export async function exporterBilanPdf(b) {
  const { jsPDF } = await import('jspdf')
  const { autoTable } = await import('jspdf-autotable')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const L = 210, M = 14, W = L - 2 * M
  const metQ = b.metrique === 'qte'
  const val = (x) => (metQ ? x.q : x.v)
  const aff = (n) => (metQ ? fmt(n) : F(n))
  const total = val(b.total)
  const maj = new Date().toLocaleDateString('fr-FR')

  // ---------- En-tête ----------
  doc.setFillColor(...MARINE); doc.rect(0, 0, L, 30, 'F')
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18)
  doc.text(`Bilan ${b.annee}${b.labo ? ' — ' + b.labo : ''}`, M, 13)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5)
  doc.text(`${b.agence || 'Agence'} · ventes grossistes · valeur au prix de cession · édité le ${maj}`, M, 20)
  // Pastille de statut
  const statut = b.complet ? 'BILAN COMPLET · 12 MOIS' : `BILAN PROVISOIRE · ${b.nbMois} MOIS SUR 12`
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8)
  const lw = doc.getTextWidth(statut) + 8
  doc.setFillColor(...(b.complet ? VERT : ORANGE)); doc.roundedRect(L - M - lw, 8, lw, 7, 3.5, 3.5, 'F')
  doc.setTextColor(255); doc.text(statut, L - M - lw + 4, 12.8)
  let y = 38

  // ---------- Chiffres clés ----------
  const cles = [
    ['Boîtes vendues', fmt(b.total.q), `sur ${b.nbMois} mois`],
    ['Valeur', F(b.total.v), b.nbMois ? `${F(b.total.v / b.nbMois)} / mois` : ''],
    ['Pharmacies clientes', fmt(b.pharmacies.length), b.nouvellesConnues ? `dont ${fmt(b.nouvelles.length)} nouvelles` : ''],
    ['Meilleur mois', b.meilleur ? NOMS_MOIS[Number(b.meilleur.mois.slice(5)) - 1] : '—', b.meilleur ? `${aff(val(b.meilleur))}${metQ ? ' boîtes' : ''}` : ''],
  ]
  const cw = (W - 9) / 4
  cles.forEach(([l, v, s], i) => {
    const x = M + i * (cw + 3)
    doc.setFillColor(...FOND); doc.roundedRect(x, y, cw, 22, 2.5, 2.5, 'F')
    doc.setTextColor(...GRIS); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text(l, x + 3.5, y + 6)
    doc.setTextColor(...MARINE); doc.setFont('helvetica', 'bold'); doc.setFontSize(v.length > 12 ? 11 : 14); doc.text(v, x + 3.5, y + 13.5)
    doc.setTextColor(...GRIS); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.text(s, x + 3.5, y + 19)
  })
  y += 29

  // Avertissements
  const notes = []
  if (!b.complet && b.manquants.length) notes.push(`Mois manquants : ${b.manquants.map(m => NOMS_MOIS[Number(m.slice(5)) - 1].toLowerCase()).join(', ')}.`)
  if (b.aVerifier.length) notes.push(`À vérifier (ventes anormalement basses) : ${b.aVerifier.map(m => NOMS_MOIS[Number(m.slice(5)) - 1].toLowerCase()).join(', ')}.`)
  if (notes.length) {
    doc.setTextColor(...ORANGE); doc.setFontSize(8.5)
    notes.forEach(n => { doc.text(doc.splitTextToSize(n, W), M, y); y += 4.5 })
    y += 2
  }

  // ---------- Graphique des 12 mois ----------
  const titre = (t, sous) => {
    if (y > 260) { doc.addPage(); y = 18 }
    doc.setTextColor(...VERT); doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.text(t, M, y)
    if (sous) { doc.setTextColor(...GRIS); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text(sous, M, y + 4.5); y += 4.5 }
    y += 3
  }
  titre(`Ventes mois par mois (${metQ ? 'boîtes' : 'FCFA'})`)
  const hG = 38, bw = W / 12
  const maxM = Math.max(...b.mois12.map(m => val(m)), 1)
  b.mois12.forEach((m, i) => {
    const x = M + i * bw + bw * 0.18, w = bw * 0.64
    const h = m.etat === 'manquant' ? 0 : Math.max(0.6, (val(m) / maxM) * (hG - 10))
    if (m.etat === 'manquant') {
      doc.setDrawColor(200, 207, 216); doc.setLineDashPattern([1, 1], 0); doc.rect(x, y + hG - 8, w, 2); doc.setLineDashPattern([], 0)
    } else {
      doc.setFillColor(...(m.etat === 'faible' ? [245, 177, 95] : b.meilleur?.mois === m.mois ? VERT : [95, 184, 155]))
      doc.rect(x, y + hG - 6 - h, w, h, 'F')
      doc.setTextColor(...MARINE); doc.setFontSize(6.5)
      doc.text(metQ ? fmt(val(m)) : `${(val(m) / 1e6).toFixed(1).replace('.', ',')} M`, x + w / 2, y + hG - 7 - h, { align: 'center' })
    }
    doc.setTextColor(...GRIS); doc.setFontSize(7); doc.text(MOIS_COURT[i], x + w / 2, y + hG - 1.5, { align: 'center' })
  })
  y += hG + 5

  // ---------- Tables ----------
  const table = (head, body, opts = {}) => {
    const droits = Object.keys(opts.columnStyles || {}).filter(k => opts.columnStyles[k].halign === 'right').map(Number)
    const parse = opts.didParseCell
    autoTable(doc, {
      showFoot: 'lastPage',
      startY: y, head: [head], body, margin: { left: M, right: M }, theme: 'plain',
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.6, textColor: MARINE },
      headStyles: { fillColor: MARINE, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [249, 250, 251] },
      ...opts,
      didParseCell: (d) => { if (droits.includes(d.column.index)) d.cell.styles.halign = 'right'; if (parse) parse(d) },
    })
    y = doc.lastAutoTable.finalY + 8
  }
  const droite = (cols) => Object.fromEntries(cols.map(c => [c, { halign: 'right' }]))

  // Comparaison
  if (b.compare) {
    const c = b.compare
    titre(`Comparaison avec ${b.annee - 1}`, `Sur les ${c.mois.length} mois présents les deux années : ${c.mois.map(mm => MOIS_COURT[Number(mm) - 1]).join(', ')}`)
    table(['', String(b.annee - 1), String(b.annee), 'Évolution'], [
      ['Boîtes', fmt(c.avant.q), fmt(c.apres.q), pctTxt(c.avant.q ? (c.apres.q - c.avant.q) / c.avant.q : null)],
      ['Valeur', F(c.avant.v), F(c.apres.v), pctTxt(c.avant.v ? (c.apres.v - c.avant.v) / c.avant.v : null)],
    ], { columnStyles: droite([1, 2, 3]) })
  }

  // Classements
  const part = (x) => (total ? `${Math.round((val(x) / total) * 100)} %` : '—')
  titre('Top 10 des produits', metQ ? 'Classés par quantité' : 'Classés par valeur')
  table(['#', 'Produit', 'Laboratoire', 'Boîtes', 'Valeur', 'Part'],
    b.produits.slice(0, 10).map(([p, x], i) => [i + 1, p, x.labo, fmt(x.q), F(x.v), part(x)]),
    { columnStyles: { 0: { cellWidth: 7 }, ...droite([3, 4, 5]) } })
  if (!b.labo) {
    titre('Laboratoires')
    table(['#', 'Laboratoire', 'Boîtes', 'Valeur', 'Part'], b.labos.map(([l, x], i) => [i + 1, l, fmt(x.q), F(x.v), part(x)]),
      { columnStyles: { 0: { cellWidth: 7 }, ...droite([2, 3, 4]) } })
  }
  titre('Villes')
  table(['#', 'Zone', 'Boîtes', 'Valeur', 'Part', 'Pharmacies'],
    b.zones.map(([z, x], i) => [i + 1, z, fmt(x.q), F(x.v), part(x), fmt(b.parZone[z]?.n || 0)]),
    { columnStyles: { 0: { cellWidth: 7 }, ...droite([2, 3, 4, 5]) } })

  // Semestres
  titre('1er semestre contre 2e semestre', `Moyenne mensuelle · S1 : ${b.nbMoisS1} mois sur 6 · S2 : ${b.nbMoisS2} mois sur 6`)
  table([b.labo ? 'Produit' : 'Laboratoire', 'S1', 'S2', 'Évolution', 'Tendance'],
    b.semestres.map(s => [s.nom, aff(val(s.s1)), aff(val(s.s2)), pctTxt(s.evo), s.tendance || '—']),
    { columnStyles: droite([1, 2, 3]),
      didParseCell: (d) => {
        if (d.section === 'body' && d.column.index === 4) {
          if (d.cell.raw === 'Accélère') d.cell.styles.textColor = VERT
          if (d.cell.raw === 'Ralentit') d.cell.styles.textColor = [180, 35, 24]
          d.cell.styles.fontStyle = 'bold'
        }
      } })

  // Pharmacies par ville
  titre('Pharmacies clientes par ville', b.nouvellesConnues ? `Nouvelle = premier achat en ${b.annee}` : `Nouvelles pharmacies : repérées dès que des ventes antérieures à ${b.annee} sont importées`)
  const zq = b.zonesPharma.reduce((t, [, x]) => t + x.q, 0), zv = b.zonesPharma.reduce((t, [, x]) => t + x.v, 0)
  table(b.nouvellesConnues ? ['Zone', 'Pharmacies', 'Nouvelles', 'Boîtes', 'Valeur'] : ['Zone', 'Pharmacies', 'Boîtes', 'Valeur'],
    b.zonesPharma.map(([z, x]) => b.nouvellesConnues ? [z, fmt(x.n), x.nouv ? `+${x.nouv}` : '—', fmt(x.q), F(x.v)] : [z, fmt(x.n), fmt(x.q), F(x.v)]),
    { columnStyles: droite(b.nouvellesConnues ? [1, 2, 3, 4] : [1, 2, 3]),
      foot: [b.nouvellesConnues ? ['TOTAL', fmt(b.pharmacies.length), `+${fmt(b.nouvelles.length)}`, fmt(zq), F(zv)] : ['TOTAL', fmt(b.pharmacies.length), fmt(zq), F(zv)]],
      footStyles: { fillColor: MARINE, textColor: 255, fontStyle: 'bold' } })

  // Pied de page : numéro de page
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(...GRIS); doc.setFont('helvetica', 'normal')
    doc.text(`MedTrack · Bilan ${b.annee} · ${b.agence || ''}`, M, 290)
    doc.text(`${i} / ${n}`, L - M, 290, { align: 'right' })
  }

  doc.save(nomFichierBilan(b).replace(/\.xlsx$/, '.pdf'))
}