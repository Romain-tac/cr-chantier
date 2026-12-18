// Génération du compte rendu : Word (.docx), aperçu imprimable (PDF), dossier ZIP, partage
const BRUN = '9A3F0C', ORANGE = 'C25A14', GRIS = 'D9D9D9', FONT = 'Book Antiqua';
const PRES_LIB = { P: 'Présent', A: 'Absent', E: 'Excusé', R: 'Représenté', '': '—' };

function crTitle(cr) { return `COMPTE-RENDU DE REUNION DE CHANTIER n°${cr.numero} du ${frDate(cr.date)}`; }
function crFileBase(ch, cr) {
  const d = cr.date.split('-').reverse().join('-');
  const clean = s => (s || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim();
  return clean(`CR${cr.numero}${ch.dossier ? ' ' + ch.dossier : ''} du ${d}`);
}
function semainesPassees(ch, cr) {
  if (cr.planning && cr.planning.passees !== '' && cr.planning.passees != null) return Number(cr.planning.passees) || 0;
  if (!ch.dateDebut) return 0;
  const days = (parseISO(cr.date) - parseISO(ch.dateDebut)) / 864e5;
  return Math.max(0, Math.floor(days / 7));
}
function personsFlat(ch) {
  const out = [];
  (ch.organismes || []).forEach(o => (o.personnes || []).forEach(p => out.push({ o, p })));
  return out;
}
function diffusionEmails(ch, cr) {
  return personsFlat(ch).filter(({ p }) => p.email && (cr.presences[p.id] || {}).D).map(({ p }) => p.email.trim());
}
async function photoData(id) {
  const p = await Store.get('photos', id);
  if (!p) return null;
  return { ...p, buf: await p.blob.arrayBuffer(), type: /png/.test(p.blob.type) ? 'png' : 'jpg' };
}
const fit = (w, h, mw, mh) => { const k = Math.min(mw / w, mh / h, 1); return { width: Math.round(w * k), height: Math.round(h * k) }; };

async function buildDocx(ch, cr) {
  const D = window.docx;
  const { Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, ImageRun,
    Header, Footer, PageNumber, TabStopType, VerticalAlign, ShadingType, HeightRule } = D;
  const bd = { style: BorderStyle.SINGLE, size: 6, color: BRUN };
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const ALL = { top: bd, bottom: bd, left: bd, right: bd, insideHorizontal: bd, insideVertical: bd };
  const NONE = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
  const W = 10204; // largeur utile en twips (A4, marges 1,5 cm)
  const R = (t, o = {}) => new TextRun({ text: t ?? '', font: FONT, size: 20, ...o });
  const lines = (t, o = {}) => String(t ?? '').split('\n').map((l, i) => new TextRun({ text: l, font: FONT, size: 20, break: i ? 1 : 0, ...o }));
  const P = (c, o = {}) => new Paragraph({ children: Array.isArray(c) ? c : [typeof c === 'string' ? R(c) : c], spacing: { after: 60 }, ...o });
  const cell = (c, o = {}) => new TableCell({
    children: Array.isArray(c) ? c : (c instanceof Paragraph || c instanceof Table) ? [c] : [P(typeof c === 'string' ? lines(c) : c, { spacing: { after: 0 }, alignment: o.align })],
    verticalAlign: VerticalAlign.CENTER, margins: { top: 40, bottom: 40, left: 70, right: 70 }, ...o
  });
  const H1 = t => new Paragraph({ children: [R(t, { bold: true, color: ORANGE, size: 22 })], spacing: { before: 280, after: 100 }, keepNext: true });
  const H2 = t => new Paragraph({ children: [R(t, { color: ORANGE })], spacing: { before: 160, after: 80 }, indent: { left: 400 }, keepNext: true });
  const table = (widths, rows, borders = ALL) => new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: widths.map(p => Math.round(W * p / 100)), borders, rows
  });
  const headRow = (labels, widths) => new TableRow({
    tableHeader: true,
    children: labels.map((l, i) => cell(P(R(l, { bold: true, size: 18 }), { alignment: AlignmentType.CENTER, spacing: { after: 0 } }), { width: { size: widths[i], type: WidthType.PERCENTAGE }, shading: { type: ShadingType.CLEAR, fill: 'FBF3EC' } }))
  });
  const simpleTable = (labels, widths, rows) => {
    const body = rows.length ? rows : [labels.map(() => '')];
    return table(widths, [headRow(labels, widths), ...body.map(r => new TableRow({ children: r.map((v, i) => cell(String(v ?? ''), { width: { size: widths[i], type: WidthType.PERCENTAGE } })) }))]);
  };

  async function photoGrid(photos) {
    const list = [];
    for (const ref of photos || []) { const d = await photoData(ref.id); if (d) list.push({ d, leg: ref.legende || '' }); }
    if (!list.length) return [];
    const rows = [];
    for (let i = 0; i < list.length; i += 2) {
      const pair = list.slice(i, i + 2);
      rows.push(new TableRow({
        cantSplit: true,
        children: [0, 1].map(k => {
          const it = pair[k];
          if (!it) return cell([P('')], { width: { size: 50, type: WidthType.PERCENTAGE } });
          const s = fit(it.d.w, it.d.h, 320, 240);
          return cell([
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [new ImageRun({ type: it.d.type, data: it.d.buf, transformation: s })] }),
            ...(it.leg ? [new Paragraph({ alignment: AlignmentType.CENTER, shading: { type: ShadingType.CLEAR, fill: GRIS }, spacing: { after: 0 }, children: [R(it.leg, { size: 16 })] })] : [])
          ], { width: { size: 50, type: WidthType.PERCENTAGE } });
        })
      }));
    }
    return [table([50, 50], rows, NONE), P('')];
  }

  async function points(list) {
    const out = [];
    for (const pt of list || []) {
      if (!pt.texte && !(pt.photos || []).length) continue;
      const o = pt.imp ? { bold: true, color: 'C00000' } : {};
      out.push(new Paragraph({
        tabStops: [{ type: TabStopType.LEFT, position: 1000 }], indent: { left: 1000, hanging: 1000 }, spacing: { after: 80 }, alignment: AlignmentType.JUSTIFIED,
        children: [R(pt.origine || '', { bold: true, size: 18 }), R('\t'), ...lines(pt.texte, o)]
      }));
      out.push(...await photoGrid(pt.photos));
    }
    if (!out.length) out.push(P(R('Sans objet', { italics: true }), { indent: { left: 1000 } }));
    return out;
  }

  // ---------- Page de garde ----------
  const garde = [];
  garde.push(table([100], [new TableRow({ children: [cell(P(R(ch.titreGarde || ch.affaire, { size: 26 }), { alignment: AlignmentType.CENTER, spacing: { after: 0 } }))] })]));
  garde.push(P(R(ch.marche || '', { size: 22 }), { alignment: AlignmentType.CENTER, spacing: { before: 200, after: 120 } }));
  garde.push(P(R("Maître d'Ouvrage", { bold: true, size: 22 }), { alignment: AlignmentType.CENTER, spacing: { after: 160 } }));
  const lm = ch.logoMoa ? await photoData(ch.logoMoa) : null;
  garde.push(table([45, 55], [new TableRow({
    children: [
      cell([new Paragraph({ alignment: AlignmentType.CENTER, children: lm ? [new ImageRun({ type: lm.type, data: lm.buf, transformation: fit(lm.w, lm.h, 200, 100) })] : [] })]),
      cell([P(lines([ch.moaNom, ch.moaAdresse].filter(Boolean).join('\n'), { size: 22 }), { alignment: AlignmentType.CENTER })])
    ]
  })], NONE));
  const plan = ch.planGarde ? await photoData(ch.planGarde) : null;
  if (plan) garde.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 }, children: [new ImageRun({ type: plan.type, data: plan.buf, transformation: fit(plan.w, plan.h, 640, 380) })] }));
  garde.push(P(R('Suivi de chantier', { bold: true, size: 36 }), { alignment: AlignmentType.CENTER, spacing: { before: 200, after: 80 } }));
  garde.push(P(R(`Compte-rendu de réunion n°${cr.numero} du ${frDate(cr.date)}`, { size: 24 }), { alignment: AlignmentType.CENTER, spacing: { after: 240 } }));
  const lo = ch.logoMoe ? await photoData(ch.logoMoe) : null;
  if (lo) garde.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: lo.type, data: lo.buf, transformation: fit(lo.w, lo.h, 190, 130) })] }));

  // ---------- Compte rendu ----------
  const body = [];
  const wHead = [25, 75];
  body.push(table(wHead, [
    new TableRow({ children: [cell(P('Maîtres d’ouvrage', { alignment: AlignmentType.CENTER, spacing: { after: 0 } })), cell(P(R(ch.moaNom, { bold: true }), { alignment: AlignmentType.CENTER, spacing: { after: 0 } }))] }),
    new TableRow({ children: [cell(P('Affaire', { alignment: AlignmentType.CENTER, spacing: { after: 0 } })), cell(P(R(ch.affaire, { bold: true }), { alignment: AlignmentType.CENTER, spacing: { after: 0 } }))] }),
    new TableRow({ children: [cell(P(R(crTitle(cr), { bold: true, size: 22 }), { alignment: AlignmentType.CENTER, spacing: { after: 0 } }), { columnSpan: 2, shading: { type: ShadingType.CLEAR, fill: 'FBF3EC' } })] })
  ]));

  // Intervenants
  const wi = [24, 19, 13, 27, 3.4, 3.4, 3.4, 3.4, 3.4];
  const pct = i => ({ width: { size: wi[i], type: WidthType.PERCENTAGE } });
  const irows = [new TableRow({ tableHeader: true, children: ['Intervenants', 'Représentant', 'Téléphone', 'e-mail', 'P', 'A', 'C', 'I', 'D'].map((l, i) => cell(P(R(l, { size: 18 }), { alignment: AlignmentType.CENTER, spacing: { after: 0 } }), pct(i))) })];
  let lastCat = null;
  for (const o of ch.organismes || []) {
    if (o.categorie !== lastCat) {
      lastCat = o.categorie;
      irows.push(new TableRow({ children: [cell(P(R(o.categorie, { bold: true, color: BRUN }), { spacing: { after: 0 } }), { columnSpan: 9 })] }));
    }
    const ps = (o.personnes || []).length ? o.personnes : [{ id: '_', nom: '' }];
    ps.forEach((p, k) => {
      const pr = cr.presences[p.id] || {};
      const x = b => b ? 'X' : '';
      const marks = [x(pr.s === 'P'), x(pr.s === 'A' || pr.s === 'E'), x(pr.C), x(pr.I), x(pr.D)];
      const cells = [];
      if (k === 0) cells.push(cell(P(lines(o.adresse, { size: 18 }), { spacing: { after: 0 } }), { ...pct(0), rowSpan: ps.length }));
      cells.push(cell(P(lines(p.nom + (pr.s === 'E' ? ' (excusé)' : pr.s === 'R' ? ' (représenté)' : ''), { size: 18 }), { alignment: AlignmentType.CENTER, spacing: { after: 0 } }), pct(1)));
      cells.push(cell(P(R(p.tel || '', { size: 18 }), { alignment: AlignmentType.CENTER, spacing: { after: 0 } }), pct(2)));
      cells.push(cell(P(R(p.email || '', { size: 16, color: '1F4E79' }), { spacing: { after: 0 } }), pct(3)));
      marks.forEach((m, i) => cells.push(cell(P(R(m, { size: 18, bold: true }), { alignment: AlignmentType.CENTER, spacing: { after: 0 } }), pct(4 + i))));
      irows.push(new TableRow({ cantSplit: true, children: cells }));
    });
  }
  body.push(P(''));
  body.push(new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: wi.map(p => Math.round(W * p / 100)), borders: ALL, rows: irows }));
  body.push(P(R('P : Présent - A : Absent - C : Convoqué - I : Invité - D : Diffusé', { size: 16, italics: true }), { spacing: { before: 60 } }));

  // 1 - Situation administrative
  const A = cr.admin || {};
  body.push(H1('1 - Situation Administrative'));
  for (const os of A.os || []) if (os.lib) body.push(P([R(os.lib), R('\t'), R(frLong(os.date))], { indent: { left: 400 }, tabStops: [{ type: TabStopType.LEFT, position: 6500 }] }));
  body.push(P([R("Jours d'intempéries"), R('\t'), R(String(A.intemperies ?? '0'))], { indent: { left: 400 }, tabStops: [{ type: TabStopType.LEFT, position: 6500 }] }));
  body.push(P(R('Autorisation(s) ou demande(s) particulière(s) ou document(s) à transmettre', { italics: true }), { indent: { left: 400 }, spacing: { before: 120, after: 80 } }));
  body.push(simpleTable(['', 'Objet', 'Expéditeur', 'Destinataires', 'Fait le', 'Retour et/ou accord'], [7, 22, 15, 20, 13, 23],
    (A.demandes || []).map(d => [d.origine, d.objet, d.exp, d.dest, d.faitLe ? frDate(d.faitLe) : '', d.retour])));

  // 2 - Diffusion
  body.push(H1('2 - Diffusion de documents en cours de réunion ou depuis la dernière réunion'));
  body.push(simpleTable(['Documents', 'Origine', 'Mairie', 'CC', 'MOE', 'Entreprises', 'Autres'], [30, 16, 10, 10, 10, 12, 12],
    (cr.diffusion || []).map(d => [d.doc, d.origine, d.mairie ? 'X' : '', d.cc ? 'X' : '', d.moe ? 'X' : '', d.ent ? 'X' : '', d.autres])));

  // 3 - Situation sur le chantier
  body.push(H1('3 - Situation sur le chantier'));
  body.push(H2('3.1 - Entreprise(s)'));
  const ents = (cr.entreprises || []).filter(e => e.nom);
  body.push(ents.length ? simpleTable(['Entreprise', 'Effectif ouvriers', 'Matériel'], [25, 20, 55], ents.map(e => [e.nom, e.effectif, e.materiel])) : P(R('Sans objet', { italics: true }), { indent: { left: 1000 } }));
  body.push(H2('3.2 - Fournitures et matériaux'));
  body.push(P(R('PIECES ET CANALISATIONS', { size: 18 }), { alignment: AlignmentType.CENTER }));
  body.push(simpleTable(['Type', 'Marque', 'Référence', 'Date de fabrication', 'Conformité CCTP (oui/non)', 'Acceptation (oui/non)'], [20, 16, 16, 16, 16, 16],
    (cr.pieces || []).map(r => [r.type, r.marque, r.ref, r.date ? frDate(r.date) : '', r.conf, r.acc])));
  body.push(P(''));
  body.push(P(R('MATERIAUX', { size: 18 }), { alignment: AlignmentType.CENTER }));
  body.push(simpleTable(['Type', 'Qualité', 'Essais réalisés…', 'par', 'Conformité CCTP (oui/non)', 'Acceptation (oui/non)'], [20, 16, 16, 16, 16, 16],
    (cr.materiaux || []).map(r => [r.type, r.qualite, r.essais, r.par, r.conf, r.acc])));
  body.push(H2('3.3 - Réception partielle et/ou essais en cours de chantier'));
  body.push(P(R('OUVRAGE/INFRASTRUCTURE', { size: 18 }), { alignment: AlignmentType.CENTER }));
  body.push(simpleTable(['Type', 'Date des essais', 'Essais réalisés…', 'par', 'Conformité CCTP (oui/non)', 'Acceptation (oui/non)'], [20, 16, 16, 16, 16, 16],
    (cr.essais || []).map(r => [r.type, r.date ? frDate(r.date) : '', r.essais, r.par, r.conf, r.acc])));

  // 4 - Déroulement
  body.push(H1('4 - Situation sur le chantier'));
  body.push(H2('4.1 - Généralités')); body.push(...await points(cr.generalites));
  body.push(H2('4.2 - Préparation de chantier')); body.push(...await points(cr.preparation));
  body.push(H2('4.3 - Planning'));
  if (cr.planning?.texte) body.push(P(lines(cr.planning.texte), { indent: { left: 1000 } }));
  const delai = Number(ch.delai) || 0, pas = semainesPassees(ch, cr);
  if (delai) {
    const rest = Math.max(0, delai - pas), f = Math.min(100, Math.round(100 * pas / delai));
    body.push(P(`Délai global : ${delai} semaine(s) — Semaines passées : ${pas} — Restant : ${rest}`, { indent: { left: 1000 } }));
    const segs = f <= 0 ? [[100, 'EADFD5']] : f >= 100 ? [[100, ORANGE]] : [[f, ORANGE], [100 - f, 'EADFD5']];
    body.push(new Table({
      width: { size: W - 1000, type: WidthType.DXA }, indent: { size: 1000, type: WidthType.DXA }, columnWidths: segs.map(s => Math.round((W - 1000) * s[0] / 100)), borders: NONE,
      rows: [new TableRow({ height: { value: 260, rule: HeightRule.EXACT }, children: segs.map(s => new TableCell({ shading: { type: ShadingType.CLEAR, fill: s[1] }, width: { size: s[0], type: WidthType.PERCENTAGE }, children: [new Paragraph('')] })) })]
    }));
  }
  body.push(H2('4.4 - Travaux effectués')); body.push(...await points(cr.travaux));
  body.push(H2('4.5 - Adaptations de chantier'));
  body.push(simpleTable(['Quoi ? Objet de la modification', 'Pourquoi ? Cause(s)', 'Validé par qui ?', 'Date'], [32, 32, 20, 16],
    (cr.adaptations || []).map(r => [r.quoi, r.pourquoi, r.qui, r.date ? frDate(r.date) : ''])));
  body.push(H2('4.6 - Suite des opérations')); body.push(...await points(cr.suite));

  body.push(H1('5 - Rédacteur du compte-rendu')); body.push(P(cr.redacteur || ch.redacteur || '', { indent: { left: 400 } }));
  body.push(H1('6 - Congés')); body.push(P(lines(cr.conges || 'Sans objet'), { indent: { left: 400 } }));
  body.push(H1('7 - Prochaine réunion')); body.push(P(lines(cr.prochaine || ''), { indent: { left: 400 } }));
  body.push(H1('8 - Validation du compte-rendu')); body.push(P(lines(ch.validation || ''), { indent: { left: 400 }, alignment: AlignmentType.JUSTIFIED }));

  const margin = { top: 850, bottom: 850, left: 850, right: 850, header: 400, footer: 400 };
  const tabR = [{ type: TabStopType.CENTER, position: W / 2 }, { type: TabStopType.RIGHT, position: W }];
  const doc = new D.Document({
    creator: ch.moeNom || '', title: crTitle(cr),
    styles: { default: { document: { run: { font: FONT, size: 20 } } } },
    sections: [
      { properties: { page: { margin } }, children: garde },
      {
        properties: { page: { margin, pageNumbers: { start: 1 } } },
        headers: { default: new Header({ children: [new Paragraph({ tabStops: tabR, children: [R(ch.sigleMoa || '', { size: 16 }), R('\t\t' + (ch.affaire || ''), { size: 16 })] })] }) },
        footers: { default: new Footer({ children: [new Paragraph({ tabStops: tabR, children: [R(ch.moeNom || '', { size: 16 }), R('\t', { size: 16 }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16 }), R(`\tCompte-rendu de chantier n°${cr.numero}`, { size: 16 })] })] }) },
        children: body
      }
    ]
  });
  return D.Packer.toBlob(doc);
}

// ---------- Aperçu HTML (impression / PDF) ----------
async function buildPreview(ch, cr) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nl = s => esc(s).replace(/\n/g, '<br>');
  const urls = [];
  const url = async id => { const p = id && await Store.get('photos', id); if (!p) return ''; const u = URL.createObjectURL(p.blob); urls.push(u); return u; };
  const tbl = (labels, rows) => `<table class="t"><tr>${labels.map(l => `<th>${esc(l)}</th>`).join('')}</tr>${(rows.length ? rows : [labels.map(() => '')]).map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table>`;
  const pts = async list => {
    let h = '';
    for (const p of list || []) {
      if (!p.texte && !(p.photos || []).length) continue;
      h += `<div class="pt"><b>${esc(p.origine)}</b><span${p.imp ? ' class="imp"' : ''}>${nl(p.texte)}</span></div>`;
      if ((p.photos || []).length) {
        h += '<div class="phs">';
        for (const r of p.photos) h += `<figure><img src="${await url(r.id)}">${r.legende ? `<figcaption>${esc(r.legende)}</figcaption>` : ''}</figure>`;
        h += '</div>';
      }
    }
    return h || '<p class="pt"><i>Sans objet</i></p>';
  };
  const x = b => b ? 'X' : '';
  let inter = '', last = null;
  for (const o of ch.organismes || []) {
    if (o.categorie !== last) { last = o.categorie; inter += `<tr><td colspan="9" class="cat">${esc(o.categorie)}</td></tr>`; }
    const ps = (o.personnes || []).length ? o.personnes : [{ id: '_', nom: '' }];
    ps.forEach((p, k) => {
      const pr = cr.presences[p.id] || {};
      inter += `<tr>${k === 0 ? `<td rowspan="${ps.length}">${nl(o.adresse)}</td>` : ''}<td>${esc(p.nom)}${pr.s === 'E' ? ' (excusé)' : pr.s === 'R' ? ' (représenté)' : ''}</td><td>${esc(p.tel)}</td><td class="m">${esc(p.email)}</td><td>${x(pr.s === 'P')}</td><td>${x(pr.s === 'A' || pr.s === 'E')}</td><td>${x(pr.C)}</td><td>${x(pr.I)}</td><td>${x(pr.D)}</td></tr>`;
    });
  }
  const A = cr.admin || {}, delai = Number(ch.delai) || 0, pas = semainesPassees(ch, cr);
  const h = `
<style>
#apercu .pg{background:#fff;color:#111;width:210mm;max-width:100%;margin:0 auto 16px;padding:14mm;font:10.5pt/1.4 "Book Antiqua",Palatino,Georgia,serif;box-shadow:0 2px 10px rgba(0,0,0,.3)}
#apercu .garde{text-align:center;display:flex;flex-direction:column;align-items:center;gap:10px;min-height:260mm;justify-content:space-around}
#apercu .tit{border:1px solid #000;padding:6px;width:100%;font-size:14pt}
#apercu table{border-collapse:collapse;width:100%;margin:6px 0}
#apercu .t td,#apercu .t th{border:1px solid #9a3f0c;padding:3px 5px;font-size:9pt;vertical-align:middle}
#apercu .t th{background:#fbf3ec;font-weight:600}
#apercu .cat{color:#9a3f0c;font-weight:700}
#apercu .m{font-size:8pt;color:#1f4e79;word-break:break-all}
#apercu h4{color:#c25a14;margin:16px 0 6px;font-size:11pt}
#apercu h5{color:#c25a14;margin:10px 0 4px 6mm;font-weight:400;font-size:10.5pt}
#apercu .pt{display:grid;grid-template-columns:16mm 1fr;margin:0 0 4px;text-align:justify}
#apercu .pt b{font-size:9pt}
#apercu .imp{color:#c00000;font-weight:700}
#apercu .phs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0 10px 16mm}
#apercu figure{margin:0;break-inside:avoid;text-align:center}
#apercu figure img{max-width:100%;max-height:60mm}
#apercu figcaption{background:#d9d9d9;font-size:8pt}
#apercu .bar{height:10px;background:#eadfd5;margin:4px 0 4px 16mm}#apercu .bar i{display:block;height:100%;background:#c25a14}
#apercu .ind{margin-left:6mm}
#apercu .barre{position:sticky;top:0;display:flex;gap:8px;justify-content:center;padding:8px;z-index:2}
@media print{#apercu .pg{box-shadow:none;margin:0;padding:0;width:auto}#apercu .garde{break-after:page;min-height:auto;height:265mm}#apercu .barre{display:none}@page{size:A4;margin:12mm}}
</style>
<div class="barre"><button class="p" id="pv-print">Imprimer / Enregistrer en PDF</button><button id="pv-close">Fermer l'aperçu</button></div>
<div class="pg garde">
 <div class="tit">${esc(ch.titreGarde || ch.affaire)}</div>
 <div>${esc(ch.marche)}<br><b>Maître d'Ouvrage</b></div>
 <div style="display:flex;gap:30px;align-items:center;justify-content:center">${ch.logoMoa ? `<img src="${await url(ch.logoMoa)}" style="max-width:200px;max-height:100px">` : ''}<div>${nl([ch.moaNom, ch.moaAdresse].filter(Boolean).join('\n'))}</div></div>
 ${ch.planGarde ? `<img src="${await url(ch.planGarde)}" style="max-width:100%;max-height:110mm">` : ''}
 <div><div style="font-size:18pt;font-weight:700">Suivi de chantier</div>Compte-rendu de réunion n°${cr.numero} du ${frDate(cr.date)}</div>
 ${ch.logoMoe ? `<img src="${await url(ch.logoMoe)}" style="max-width:190px;max-height:130px">` : ''}
</div>
<div class="pg">
 <table class="t"><tr><td style="width:25%;text-align:center">Maîtres d’ouvrage</td><td style="text-align:center"><b>${esc(ch.moaNom)}</b></td></tr>
 <tr><td style="text-align:center">Affaire</td><td style="text-align:center"><b>${esc(ch.affaire)}</b></td></tr>
 <tr><th colspan="2">${esc(crTitle(cr))}</th></tr></table>
 <table class="t"><tr><th>Intervenants</th><th>Représentant</th><th>Téléphone</th><th>e-mail</th><th>P</th><th>A</th><th>C</th><th>I</th><th>D</th></tr>${inter}</table>
 <div style="font-size:8pt"><i>P : Présent - A : Absent - C : Convoqué - I : Invité - D : Diffusé</i></div>
 <h4>1 - Situation Administrative</h4>
 <div class="ind">${(A.os || []).filter(o => o.lib).map(o => `${esc(o.lib)} — ${esc(frLong(o.date))}<br>`).join('')}Jours d'intempéries : ${esc(A.intemperies ?? '0')}</div>
 <div class="ind"><i>Autorisation(s) ou demande(s) particulière(s) ou document(s) à transmettre</i></div>
 ${tbl(['', 'Objet', 'Expéditeur', 'Destinataires', 'Fait le', 'Retour et/ou accord'], (A.demandes || []).map(d => [d.origine, d.objet, d.exp, d.dest, d.faitLe ? frDate(d.faitLe) : '', d.retour]))}
 <h4>2 - Diffusion de documents en cours de réunion ou depuis la dernière réunion</h4>
 ${tbl(['Documents', 'Origine', 'Mairie', 'CC', 'MOE', 'Entreprises', 'Autres'], (cr.diffusion || []).map(d => [d.doc, d.origine, x(d.mairie), x(d.cc), x(d.moe), x(d.ent), d.autres]))}
 <h4>3 - Situation sur le chantier</h4>
 <h5>3.1 - Entreprise(s)</h5>${tbl(['Entreprise', 'Effectif ouvriers', 'Matériel'], (cr.entreprises || []).filter(e => e.nom).map(e => [e.nom, e.effectif, e.materiel]))}
 <h5>3.2 - Fournitures et matériaux</h5>
 ${tbl(['Pièces / canalisations', 'Marque', 'Référence', 'Date fab.', 'Conformité CCTP', 'Acceptation'], (cr.pieces || []).map(r => [r.type, r.marque, r.ref, r.date ? frDate(r.date) : '', r.conf, r.acc]))}
 ${tbl(['Matériaux', 'Qualité', 'Essais réalisés…', 'par', 'Conformité CCTP', 'Acceptation'], (cr.materiaux || []).map(r => [r.type, r.qualite, r.essais, r.par, r.conf, r.acc]))}
 <h5>3.3 - Réception partielle et/ou essais en cours de chantier</h5>
 ${tbl(['Ouvrage / infrastructure', 'Date des essais', 'Essais réalisés…', 'par', 'Conformité CCTP', 'Acceptation'], (cr.essais || []).map(r => [r.type, r.date ? frDate(r.date) : '', r.essais, r.par, r.conf, r.acc]))}
 <h4>4 - Situation sur le chantier</h4>
 <h5>4.1 - Généralités</h5>${await pts(cr.generalites)}
 <h5>4.2 - Préparation de chantier</h5>${await pts(cr.preparation)}
 <h5>4.3 - Planning</h5><div class="pt"><span></span><span>${nl(cr.planning?.texte)}${delai ? `<br>Délai global : ${delai} semaine(s) — Semaines passées : ${pas} — Restant : ${Math.max(0, delai - pas)}` : ''}</span></div>
 ${delai ? `<div class="bar"><i style="width:${Math.min(100, 100 * pas / delai)}%"></i></div>` : ''}
 <h5>4.4 - Travaux effectués</h5>${await pts(cr.travaux)}
 <h5>4.5 - Adaptations de chantier</h5>${tbl(['Quoi ?', 'Pourquoi ?', 'Validé par qui ?', 'Date'], (cr.adaptations || []).map(r => [r.quoi, r.pourquoi, r.qui, r.date ? frDate(r.date) : '']))}
 <h5>4.6 - Suite des opérations</h5>${await pts(cr.suite)}
 <h4>5 - Rédacteur du compte-rendu</h4><div class="ind">${esc(cr.redacteur || ch.redacteur)}</div>
 <h4>6 - Congés</h4><div class="ind">${nl(cr.conges || 'Sans objet')}</div>
 <h4>7 - Prochaine réunion</h4><div class="ind">${nl(cr.prochaine)}</div>
 <h4>8 - Validation du compte-rendu</h4><div class="ind">${nl(ch.validation)}</div>
</div>`;
  return { html: h, urls };
}

// ---------- Dossier ZIP d'un chantier ----------
async function buildFolderZip(ch, crs, onProgress) {
  const zip = new JSZip();
  const root = zip.folder(`${ch.dossier ? ch.dossier + ' - ' : ''}${ch.affaire}`.replace(/[\\/:*?"<>|]/g, ''));
  const sorted = [...crs].sort((a, b) => a.numero - b.numero);
  for (let i = 0; i < sorted.length; i++) {
    const cr = sorted[i];
    onProgress?.(`CR n°${cr.numero} (${i + 1}/${sorted.length})`);
    root.file(crFileBase(ch, cr) + '.docx', await buildDocx(ch, cr));
    root.file(crFileBase(ch, cr) + '.pdf', await buildPdf(ch, cr));
    let n = 0;
    for (const k of ['generalites', 'preparation', 'travaux', 'suite']) for (const p of cr[k] || []) for (const r of p.photos || []) {
      const ph = await Store.get('photos', r.id); if (!ph) continue;
      n++;
      const leg = (r.legende || '').replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
      root.folder('Photos').folder(`CR${cr.numero}`).file(`${String(n).padStart(2, '0')}${leg ? ' ' + leg : ''}.jpg`, ph.blob);
    }
  }
  return zip.generateAsync({ type: 'blob' });
}

// ---------- Partage (feuille de partage Android : OneDrive, Outlook, Gmail, Teams…) ----------
async function shareFile(blob, name, title, text) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title, text }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancel'; }
  }
  downloadBlob(blob, name);
  return 'downloaded';
}
function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
