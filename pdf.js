// Génération du compte rendu en PDF (pdfmake) — c'est ce format qui se partage vers OneDrive / Outlook sur Android
const C_BRUN = '#9a3f0c', C_OR = '#c25a14', C_FOND = '#fbf3ec';

async function photoDataURL(id) {
  const p = id && await Store.get('photos', id);
  if (!p) return null;
  return { url: await blobToDataURL(p.blob), w: p.w, h: p.h };
}

async function buildPdf(ch, cr) {
  const brd = { hLineColor: () => C_BRUN, vLineColor: () => C_BRUN, hLineWidth: () => 0.6, vLineWidth: () => 0.6, paddingTop: () => 2, paddingBottom: () => 2, paddingLeft: () => 4, paddingRight: () => 4 };
  const H1 = t => ({ text: t, bold: true, color: C_OR, fontSize: 11, margin: [0, 14, 0, 5] });
  const H2 = t => ({ text: t, color: C_OR, margin: [18, 8, 0, 4] });
  const th = t => ({ text: t, bold: true, fontSize: 8, alignment: 'center', fillColor: C_FOND });
  const tbl = (labels, widths, rows) => ({
    table: { headerRows: 1, widths, body: [labels.map(th), ...(rows.length ? rows : [labels.map(() => '')]).map(r => r.map(v => ({ text: String(v ?? ''), fontSize: 8.5 })))] },
    layout: brd, margin: [0, 2, 0, 4]
  });
  const x = b => b ? 'X' : '';

  async function photoBlock(photos) {
    const list = [];
    for (const r of photos || []) { const d = await photoDataURL(r.id); if (d) list.push({ d, leg: r.legende || '' }); }
    if (!list.length) return null;
    const body = [];
    for (let i = 0; i < list.length; i += 2) {
      body.push([0, 1].map(k => {
        const it = list[i + k];
        if (!it) return { text: '' };
        return { stack: [{ image: it.d.url, fit: [225, 170], alignment: 'center' }, ...(it.leg ? [{ text: it.leg, fontSize: 7.5, alignment: 'center', fillColor: '#d9d9d9', margin: [0, 1, 0, 0] }] : [])], unbreakable: true };
      }));
    }
    return { table: { widths: ['*', '*'], body, dontBreakRows: true }, layout: 'noBorders', margin: [48, 2, 0, 8] };
  }
  async function points(list) {
    const out = [];
    for (const p of list || []) {
      if (!p.texte && !(p.photos || []).length) continue;
      out.push({ columns: [{ width: 48, text: p.origine || '', bold: true, fontSize: 8.5 }, { width: '*', text: p.texte || '', alignment: 'justify', ...(p.imp ? { bold: true, color: '#c00000' } : {}) }], margin: [0, 0, 0, 3] });
      const pb = await photoBlock(p.photos); if (pb) out.push(pb);
    }
    if (!out.length) out.push({ text: 'Sans objet', italics: true, margin: [48, 0, 0, 3] });
    return out;
  }

  // Page de garde
  const lm = await photoDataURL(ch.logoMoa), plan = await photoDataURL(ch.planGarde), lo = await photoDataURL(ch.logoMoe);
  const garde = [
    { table: { widths: ['*'], body: [[{ text: ch.titreGarde || ch.affaire, fontSize: 14, alignment: 'center', margin: [0, 3] }]] }, layout: { hLineWidth: () => 0.8, vLineWidth: () => 0.8 } },
    { text: ch.marche || '', alignment: 'center', margin: [0, 10, 0, 4], fontSize: 11 },
    { text: "Maître d'Ouvrage", bold: true, alignment: 'center', margin: [0, 0, 0, 8], fontSize: 11 },
    { columns: [lm ? { image: lm.url, fit: [170, 85], alignment: 'center', width: '45%' } : { text: '', width: '45%' }, { text: [ch.moaNom, ch.moaAdresse].filter(Boolean).join('\n'), alignment: 'center', fontSize: 11, width: '55%', margin: [0, 10, 0, 0] }] },
    plan ? { image: plan.url, fit: [515, 330], alignment: 'center', margin: [0, 16, 0, 16] } : { text: '', margin: [0, 120] },
    { text: 'Suivi de chantier', bold: true, fontSize: 18, alignment: 'center', margin: [0, 6, 0, 2] },
    { text: `Compte-rendu de réunion n°${cr.numero} du ${frDate(cr.date)}`, alignment: 'center', fontSize: 11, margin: [0, 0, 0, 14] },
    lo ? { image: lo.url, fit: [160, 110], alignment: 'center', pageBreak: 'after' } : { text: '', pageBreak: 'after' }
  ];

  // Intervenants
  const ib = [['Intervenants', 'Représentant', 'Téléphone', 'e-mail', 'P', 'A', 'C', 'I', 'D'].map(th)];
  let last = null;
  for (const o of ch.organismes || []) {
    if (o.categorie !== last) { last = o.categorie; ib.push([{ text: o.categorie, bold: true, color: C_BRUN, colSpan: 9, fontSize: 9 }, {}, {}, {}, {}, {}, {}, {}, {}]); }
    const ps = (o.personnes || []).length ? o.personnes : [{ id: '_', nom: '' }];
    ps.forEach((p, k) => {
      const pr = cr.presences[p.id] || {};
      ib.push([
        k === 0 ? { text: o.adresse || '', rowSpan: ps.length, fontSize: 8 } : {},
        { text: (p.nom || '') + (pr.s === 'E' ? ' (excusé)' : pr.s === 'R' ? ' (représenté)' : ''), fontSize: 8, alignment: 'center' },
        { text: p.tel || '', fontSize: 8, alignment: 'center' },
        { text: p.email || '', fontSize: 7, color: '#1f4e79' },
        ...[x(pr.s === 'P'), x(pr.s === 'A' || pr.s === 'E'), x(pr.C), x(pr.I), x(pr.D)].map(t => ({ text: t, bold: true, fontSize: 8, alignment: 'center' }))
      ]);
    });
  }
  const A = cr.admin || {}, delai = Number(ch.delai) || 0, pas = semainesPassees(ch, cr);
  const barW = 467, f = delai ? Math.min(1, pas / delai) : 0;

  const content = [
    ...garde,
    {
      table: {
        widths: ['25%', '*'], body: [
          [{ text: 'Maîtres d’ouvrage', alignment: 'center' }, { text: ch.moaNom || '', bold: true, alignment: 'center' }],
          [{ text: 'Affaire', alignment: 'center' }, { text: ch.affaire || '', bold: true, alignment: 'center' }],
          [{ text: crTitle(cr), bold: true, alignment: 'center', colSpan: 2, fillColor: C_FOND, fontSize: 10.5 }, {}]]
      }, layout: brd
    },
    { table: { headerRows: 1, dontBreakRows: true, widths: ['22%', '19%', '13%', '*', 11, 11, 11, 11, 11], body: ib }, layout: brd, margin: [0, 8, 0, 2] },
    { text: 'P : Présent - A : Absent - C : Convoqué - I : Invité - D : Diffusé', italics: true, fontSize: 7.5 },
    H1('1 - Situation Administrative'),
    ...(A.os || []).filter(o => o.lib).map(o => ({ columns: [{ text: o.lib, width: 300 }, { text: frLong(o.date) }], margin: [18, 0, 0, 2] })),
    { columns: [{ text: "Jours d'intempéries", width: 300 }, { text: String(A.intemperies ?? '0') }], margin: [18, 0, 0, 4] },
    { text: 'Autorisation(s) ou demande(s) particulière(s) ou document(s) à transmettre', italics: true, margin: [18, 4, 0, 2] },
    tbl(['', 'Objet', 'Expéditeur', 'Destinataires', 'Fait le', 'Retour et/ou accord'], [32, '*', 60, 80, 52, 95], (A.demandes || []).map(d => [d.origine, d.objet, d.exp, d.dest, d.faitLe ? frDate(d.faitLe) : '', d.retour])),
    H1('2 - Diffusion de documents en cours de réunion ou depuis la dernière réunion'),
    tbl(['Documents', 'Origine', 'Mairie', 'CC', 'MOE', 'Entreprises', 'Autres'], ['*', 70, 40, 40, 40, 52, 60], (cr.diffusion || []).map(d => [d.doc, d.origine, x(d.mairie), x(d.cc), x(d.moe), x(d.ent), d.autres])),
    H1('3 - Situation sur le chantier'),
    H2('3.1 - Entreprise(s)'),
    tbl(['Entreprise', 'Effectif ouvriers', 'Matériel'], [110, 70, '*'], (cr.entreprises || []).filter(e => e.nom).map(e => [e.nom, e.effectif, e.materiel])),
    H2('3.2 - Fournitures et matériaux'),
    tbl(['Pièces et canalisations', 'Marque', 'Référence', 'Date de fabrication', 'Conformité CCTP (oui/non)', 'Acceptation (oui/non)'], ['*', 70, 70, 62, 62, 62], (cr.pieces || []).map(r => [r.type, r.marque, r.ref, r.date ? frDate(r.date) : '', r.conf, r.acc])),
    tbl(['Matériaux', 'Qualité', 'Essais réalisés…', 'par', 'Conformité CCTP (oui/non)', 'Acceptation (oui/non)'], ['*', 70, 70, 62, 62, 62], (cr.materiaux || []).map(r => [r.type, r.qualite, r.essais, r.par, r.conf, r.acc])),
    H2('3.3 - Réception partielle et/ou essais en cours de chantier'),
    tbl(['Ouvrage / infrastructure', 'Date des essais', 'Essais réalisés…', 'par', 'Conformité CCTP (oui/non)', 'Acceptation (oui/non)'], ['*', 62, 70, 70, 62, 62], (cr.essais || []).map(r => [r.type, r.date ? frDate(r.date) : '', r.essais, r.par, r.conf, r.acc])),
    H1('4 - Situation sur le chantier'),
    H2('4.1 - Généralités'), ...await points(cr.generalites),
    H2('4.2 - Préparation de chantier'), ...await points(cr.preparation),
    H2('4.3 - Planning'),
    ...(cr.planning?.texte ? [{ text: cr.planning.texte, margin: [48, 0, 0, 3] }] : []),
    ...(delai ? [
      { text: `Délai global : ${delai} semaine(s) — Semaines passées : ${pas} — Restant : ${Math.max(0, delai - pas)}`, margin: [48, 0, 0, 3] },
      { canvas: [{ type: 'rect', x: 0, y: 0, w: barW, h: 9, color: '#eadfd5' }, ...(f > 0 ? [{ type: 'rect', x: 0, y: 0, w: barW * f, h: 9, color: C_OR }] : [])], margin: [48, 0, 0, 6] }] : []),
    H2('4.4 - Travaux effectués'), ...await points(cr.travaux),
    H2('4.5 - Adaptations de chantier'),
    tbl(['Quoi ? Objet de la modification', 'Pourquoi ? Cause(s)', 'Validé par qui ?', 'Date'], ['*', '*', 90, 60], (cr.adaptations || []).map(r => [r.quoi, r.pourquoi, r.qui, r.date ? frDate(r.date) : ''])),
    H2('4.6 - Suite des opérations'), ...await points(cr.suite),
    H1('5 - Rédacteur du compte-rendu'), { text: cr.redacteur || ch.redacteur || '', margin: [18, 0, 0, 0] },
    H1('6 - Congés'), { text: cr.conges || 'Sans objet', margin: [18, 0, 0, 0] },
    H1('7 - Prochaine réunion'), { text: cr.prochaine || '', margin: [18, 0, 0, 0] },
    H1('8 - Validation du compte-rendu'), { text: ch.validation || '', margin: [18, 0, 0, 0], alignment: 'justify' }
  ];

  const def = {
    pageSize: 'A4', pageMargins: [40, 46, 40, 46],
    info: { title: crTitle(cr), author: ch.moeNom || '' },
    defaultStyle: { fontSize: 9.5, lineHeight: 1.15 },
    header: p => p === 1 ? null : { columns: [{ text: ch.sigleMoa || '' }, { text: ch.affaire || '', alignment: 'right' }], fontSize: 8, margin: [40, 20, 40, 0], color: '#444' },
    footer: (p) => p === 1 ? null : { columns: [{ text: ch.moeNom || '' }, { text: String(p - 1), alignment: 'center' }, { text: `Compte-rendu de chantier n°${cr.numero}`, alignment: 'right' }], fontSize: 8, margin: [40, 14, 40, 0], color: '#444' },
    content
  };
  return new Promise((res, rej) => {
    try { pdfMake.createPdf(def).getBlob(b => res(new Blob([b], { type: 'application/pdf' }))); } catch (e) { rej(e); }
  });
}
