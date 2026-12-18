// CR Chantier — application de terrain pour les comptes rendus de réunion de chantier
const CATS = ['Maître d’ouvrage', 'Maître d’œuvre', 'Commune', 'Entreprises Travaux', 'Concessionnaires', 'Coordonnateur SPS', 'Autres intervenants'];
const PT_KEYS = { generalites: '4.1 - Généralités', preparation: '4.2 - Préparation de chantier', travaux: '4.4 - Travaux effectués', suite: '4.6 - Suite des opérations' };
const VALIDATION = 'Sans remarque de la part des intervenants 1 semaine après la diffusion de ce compte-rendu ce dernier sera accepté et considéré comme une pièce du marché à part entière.';
const S = { chantiers: [], ch: null, crs: [], cr: null, tab: 'crs' };
const $ = s => document.querySelector(s);
const app = $("#app"), topbar = $("#top");
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o ?? null));

function toast(msg, ms = 2600) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function modal(html, onClick) {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="card">${html}</div>`;
  m.addEventListener('click', e => { if (e.target === m) m.remove(); else onClick?.(e, m); });
  document.body.appendChild(m); return m;
}
function ask(msg, okLabel = 'Supprimer') {
  return new Promise(r => {
    const m = modal(`<p style="margin-top:0">${esc(msg)}</p><div class="addbar" style="justify-content:flex-end"><button class="g" data-r="0">Annuler</button><button class="p" data-r="1">${esc(okLabel)}</button></div>`,
      (e, m) => { const b = e.target.closest('[data-r]'); if (b) { m.remove(); r(b.dataset.r === '1'); } });
  });
}
function busy(msg) {
  const m = modal(`<p style="margin:0" id="busy">${esc(msg)}</p>`);
  return { set: t => { const p = m.querySelector('#busy'); if (p) p.textContent = t; }, close: () => m.remove() };
}
function setTop(title, left = '', right = '') {
  topbar.innerHTML = `${left}<h1>${esc(title)}</h1><span class="save" id="savest"></span>${right}`;
}
function getPath(o, path) { return path.split('.').reduce((a, k) => a?.[k], o); }
function setPath(o, path, v) {
  const ks = path.split('.'); let a = o;
  for (let i = 0; i < ks.length - 1; i++) { if (a[ks[i]] == null) a[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; a = a[ks[i]]; }
  a[ks[ks.length - 1]] = v;
}

// ---------- Enregistrement automatique ----------
let saveT = null, saveWhat = new Set();
function dirty(what) {
  saveWhat.add(what);
  const s = $('#savest'); if (s) s.textContent = 'Enregistrement…';
  clearTimeout(saveT); saveT = setTimeout(flush, 500);
}
async function flush() {
  clearTimeout(saveT);
  const w = [...saveWhat]; saveWhat.clear();
  try {
    if (w.includes('cr') && S.cr) { S.cr.modifie = new Date().toISOString(); await Store.put('crs', S.cr); }
    if (w.includes('ch') && S.ch) { S.ch.modifie = new Date().toISOString(); await Store.put('chantiers', S.ch); }
    const s = $('#savest'); if (s) s.textContent = 'Enregistré ✓';
  } catch (e) { toast('Erreur d’enregistrement : ' + e.message, 5000); }
}
addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

// ---------- Création ----------
function newChantier() {
  return {
    id: uid(), cree: new Date().toISOString(), dossier: '', affaire: '', titreGarde: '', marche: 'Marché à procédure adaptée',
    sigleMoa: '', moaNom: '', moaAdresse: '', moeNom: "VRD'EAU Conseils", redacteur: '', jour: 'jeudi', heure: '9h00', lieu: 'sur le site des travaux',
    dateDebut: '', delai: '', validation: VALIDATION, logoMoa: null, planGarde: null, logoMoe: null,
    organismes: [
      { id: uid(), categorie: CATS[0], adresse: '', personnes: [] },
      { id: uid(), categorie: CATS[1], adresse: "vrd’EAU Conseils\n61 rue de VERNET\n23 000 GUERET", personnes: [] },
      { id: uid(), categorie: CATS[3], adresse: '', personnes: [] }]
  };
}
const pt = (origine, texte = '', imp = false) => ({ id: uid(), origine, texte, imp, photos: [] });
const stripPhotos = list => (list || []).map(p => ({ ...p, id: uid(), photos: [] }));

function newCr(ch, prev, keep = {}) {
  const numero = prev ? prev.numero + 1 : 1, date = todayISO();
  const presences = {};
  for (const { p } of personsFlat(ch)) {
    const o = prev?.presences?.[p.id];
    presences[p.id] = o ? { s: '', C: o.C, I: o.I, D: o.D } : { s: '', C: true, I: false, D: true };
  }
  const k = n => keep[n] !== false && prev;
  return {
    id: uid(), chantierId: ch.id, numero, date, cree: new Date().toISOString(), presences,
    admin: k('admin') ? clone(prev.admin) : { os: [{ lib: 'OS n°1 : Démarrage des travaux', date: '' }], intemperies: '0', demandes: [] },
    diffusion: [],
    entreprises: prev ? clone(prev.entreprises) : [{ nom: '', effectif: '', materiel: '' }],
    pieces: prev ? clone(prev.pieces) : [], materiaux: prev ? clone(prev.materiaux) : [], essais: prev ? clone(prev.essais) : [],
    generalites: k('generalites') ? stripPhotos(prev.generalites) : [
      pt('', 'Toute modification de produit, méthode établis dans le cahier des charges et l’offre initiale doit être signalée par écrit au maître d’œuvre et d’ouvrage et avoir leur validation écrite avant tout commencement des travaux concernant cette modification.'),
      pt('', `La date des réunions de chantier est fixée les ${ch.jour || 'jeudi'} à ${ch.heure || '9h00'} ${ch.lieu || ''}.`.replace(/\s+\./, '.'))],
    preparation: k('preparation') ? stripPhotos(prev.preparation) : [],
    planning: { texte: prev?.planning?.texte || (ch.dateDebut ? `Date de début des travaux le ${frDate(ch.dateDebut)} pour une durée de ${ch.delai || '…'} semaines.` : ''), passees: '' },
    travaux: k('travaux') ? stripPhotos(prev.travaux) : [],
    adaptations: prev ? clone(prev.adaptations) : [],
    suite: k('suite') ? stripPhotos(prev.suite) : [],
    redacteur: ch.redacteur || prev?.redacteur || '',
    conges: prev?.conges || 'Sans objet',
    prochaine: `La prochaine réunion de chantier se tiendra le ${frLong(addDays(date, 7))} à ${ch.heure || '9h00'} ${ch.lieu || ''}.`.replace(/\s+\./, '.')
  };
}

// ---------- Routage ----------
async function route() {
  await flush();
  const [, kind, id] = location.hash.split('/');
  S.chantiers = (await Store.all('chantiers')).sort((a, b) => (b.modifie || b.cree).localeCompare(a.modifie || a.cree));
  if (kind === 'c' && id) {
    S.ch = await Store.get('chantiers', id); if (!S.ch) return go('#/');
    S.crs = (await Store.crsOf(id)).sort((a, b) => b.numero - a.numero);
    return viewChantier();
  }
  if (kind === 'r' && id) {
    S.cr = await Store.get('crs', id); if (!S.cr) return go('#/');
    S.ch = await Store.get('chantiers', S.cr.chantierId);
    return viewCr();
  }
  S.ch = S.cr = null;
  viewHome();
}
const go = h => { if (location.hash === h) route(); else location.hash = h; };
addEventListener('hashchange', route);

// ---------- Accueil : dossiers de chantier ----------
async function viewHome() {
  setTop('Comptes rendus de chantier', '', `<button class="p" data-a="newch">+ Chantier</button>`);
  const counts = {};
  for (const c of await Store.all('crs')) counts[c.chantierId] = (counts[c.chantierId] || 0) + 1;
  app.innerHTML = `
  <h2>Dossiers de chantier</h2>
  ${S.chantiers.length ? `<div class="grid">${S.chantiers.map(c => `
    <div class="card dossier" data-a="open" data-id="${c.id}"><div class="f"></div><div>
      <h3>${esc(c.affaire || 'Chantier sans nom')}</h3>
      <div class="muted">${esc([c.dossier, c.moaNom].filter(Boolean).join(' · '))}</div>
      <div style="margin-top:6px"><span class="badge">${counts[c.id] || 0} compte(s) rendu(s)</span></div></div></div>`).join('')}</div>`
      : `<div class="card empty"><p>Aucun chantier pour l’instant. Créez-en un, ou restaurez une sauvegarde (par exemple le chantier exemple fourni).</p><div class="addbar" style="justify-content:center"><button class="p" data-a="newch">Créer un chantier</button></div></div>`}
  <div class="card" style="margin-top:20px">
    <h3 class="sec">Sauvegarde</h3>
    <p class="muted" style="margin-top:0">Les données sont enregistrées sur cette tablette. Faites régulièrement une sauvegarde complète (chantiers, CR et photos) et rangez-la sur OneDrive : elle permet aussi de transférer vos chantiers sur une autre tablette ou un PC.</p>
    <div class="addbar"><button class="b" data-a="backup">Créer une sauvegarde</button><button class="g" data-a="restore">Restaurer une sauvegarde</button></div>
    <input type="file" id="restorefile" accept=".json,.txt,application/json,text/plain" hidden>
  </div>`;
}

// ---------- Dossier d'un chantier ----------
function viewChantier() {
  const ch = S.ch;
  setTop(ch.affaire || 'Nouveau chantier', `<button class="ic" data-a="home" aria-label="Retour">←</button>`, `<button class="p" data-a="newcr">+ Nouveau CR</button>`);
  const tabs = [['crs', 'Comptes rendus'], ['inter', 'Intervenants'], ['infos', 'Infos & page de garde']];
  app.innerHTML = `
  <div class="tabs">${tabs.map(([k, l]) => `<button data-a="tab" data-t="${k}" class="${S.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div id="tabc"></div>`;
  ({ crs: tabCrs, inter: tabInter, infos: tabInfos })[S.tab]();
}
function tabCrs() {
  const ch = S.ch;
  $('#tabc').innerHTML = `
  <div class="card">
    ${S.crs.length ? S.crs.map(c => `
      <div class="crl" data-a="opencr" data-id="${c.id}"><div class="num">${c.numero}</div>
        <div style="flex:1"><b>CR n°${c.numero} du ${esc(frDate(c.date))}</b><div class="muted">${countPhotos(c)} photo(s) · modifié le ${esc(new Date(c.modifie || c.cree).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }))}</div></div>
        <button class="g nf" data-a="sharecr" data-id="${c.id}">Partager</button></div>`).join('')
      : `<div class="empty">Aucun compte rendu. Appuyez sur <b>+ Nouveau CR</b> : la fiche est créée à la date du jour.</div>`}
  </div>
  <div class="card" style="margin-top:14px">
    <h3 class="sec">Partager le dossier du chantier</h3>
    <p class="muted" style="margin-top:0">Envoie tous les comptes rendus en PDF vers OneDrive, Outlook, Teams… ou télécharge un .zip avec les versions Word, PDF et toutes les photos classées par CR.</p>
    <div class="addbar"><button class="b" data-a="sharefolder" ${S.crs.length ? '' : 'disabled'}>Partager tous les PDF</button><button class="g" data-a="zipfolder" ${S.crs.length ? '' : 'disabled'}>Télécharger le dossier (.zip)</button><button class="d" data-a="delch">Supprimer le chantier</button></div>
  </div>`;
}
const countPhotos = c => Object.keys(PT_KEYS).reduce((n, k) => n + (c[k] || []).reduce((m, p) => m + (p.photos || []).length, 0), 0);

function tabInter() {
  const ch = S.ch;
  $('#tabc').innerHTML = `
  <p class="muted" style="margin-top:0">Ces intervenants alimentent le menu déroulant des présences de chaque compte rendu.</p>
  ${(ch.organismes || []).map((o, i) => `
  <div class="card" style="margin-bottom:12px">
    <div class="row">
      <div><label>Catégorie</label><select data-cb="organismes.${i}.categorie">${CATS.concat(CATS.includes(o.categorie) ? [] : [o.categorie]).map(c => `<option ${c === o.categorie ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <div style="flex:2 1 260px"><label>Organisme et adresse (1re ligne = nom)</label><textarea rows="3" data-cb="organismes.${i}.adresse">${esc(o.adresse)}</textarea></div>
      <div class="nf" style="display:flex;gap:4px"><button class="ic" data-a="orgup" data-i="${i}" aria-label="Monter">↑</button><button class="ic" data-a="orgdown" data-i="${i}" aria-label="Descendre">↓</button><button class="ic d" data-a="delorg" data-i="${i}" aria-label="Supprimer l’organisme">✕</button></div>
    </div>
    <div class="scroll"><table class="tbl" style="margin-top:8px;min-width:560px"><tr><th>Représentant</th><th>Téléphone</th><th>E-mail</th><th></th></tr>
    ${(o.personnes || []).map((p, j) => `<tr>
      <td><input data-cb="organismes.${i}.personnes.${j}.nom" value="${esc(p.nom)}" placeholder="M. NOM Prénom"></td>
      <td style="width:150px"><input type="tel" data-cb="organismes.${i}.personnes.${j}.tel" value="${esc(p.tel)}"></td>
      <td><input type="email" data-cb="organismes.${i}.personnes.${j}.email" value="${esc(p.email)}"></td>
      <td style="width:44px"><button class="ic d" data-a="delpers" data-i="${i}" data-j="${j}" aria-label="Retirer">✕</button></td></tr>`).join('')}
    </table></div>
    <button class="g" data-a="addpers" data-i="${i}" style="margin-top:6px">+ Représentant</button>
  </div>`).join('')}
  <button class="p" data-a="addorg">+ Organisme</button>`;
}

function imgField(key, label) {
  return `<div><label>${label}</label><div class="row" style="align-items:center"><img class="thumb nf" id="img-${key}" alt="" ${S.ch[key] ? '' : 'hidden'}>
    <div class="nf addbar" style="margin:0"><button class="g" data-a="pickimg" data-k="${key}">${S.ch[key] ? 'Changer' : 'Choisir une image'}</button>${S.ch[key] ? `<button class="d" data-a="rmimg" data-k="${key}">Retirer</button>` : ''}</div></div></div>`;
}
async function showThumb(key) {
  const im = $('#img-' + key); const id = S.ch[key];
  if (!im || !id) return;
  const p = await Store.get('photos', id); if (p) { im.src = URL.createObjectURL(p.blob); im.hidden = false; }
}
function tabInfos() {
  const c = S.ch;
  const f = (k, l, t = 'text', ex = '') => `<div><label>${l}</label><input type="${t}" data-cb="${k}" value="${esc(c[k])}" ${ex}></div>`;
  $('#tabc').innerHTML = `
  <div class="card"><h3 class="sec">Affaire</h3>
    <div class="row">${f('dossier', 'N° de dossier', 'text', 'placeholder="34-26"')}${f('affaire', 'Intitulé de l’affaire (en-tête du CR)')}</div>
    <div class="row" style="margin-top:10px">${f('titreGarde', 'Titre de la page de garde')}${f('marche', 'Type de marché')}</div>
    <div class="row" style="margin-top:10px">${f('dateDebut', 'Début des travaux', 'date')}${f('delai', 'Délai global (semaines)', 'number', 'inputmode="numeric"')}</div>
    <div class="row" style="margin-top:10px">${f('jour', 'Jour des réunions')}${f('heure', 'Heure')}${f('lieu', 'Lieu')}</div>
  </div>
  <div class="card" style="margin-top:14px"><h3 class="sec">Maître d’ouvrage</h3>
    <div class="row">${f('moaNom', 'Nom')}${f('sigleMoa', 'Sigle (en-tête de page)', 'text', 'placeholder="CAGG"')}</div>
    <div style="margin-top:10px"><label>Adresse (page de garde)</label><textarea rows="2" data-cb="moaAdresse">${esc(c.moaAdresse)}</textarea></div>
    <div class="row" style="margin-top:10px">${imgField('logoMoa', 'Logo du maître d’ouvrage')}${imgField('planGarde', 'Plan / photo de la page de garde')}</div>
  </div>
  <div class="card" style="margin-top:14px"><h3 class="sec">Maître d’œuvre</h3>
    <div class="row">${f('moeNom', 'Nom (pied de page)')}${f('redacteur', 'Rédacteur des comptes rendus', 'text', 'placeholder="Prénom NOM - VRD\'eau conseils"')}</div>
    <div class="row" style="margin-top:10px">${imgField('logoMoe', 'Logo du maître d’œuvre')}</div>
    <div style="margin-top:10px"><label>Texte de validation du compte rendu (rubrique 8)</label><textarea rows="3" data-cb="validation">${esc(c.validation)}</textarea></div>
  </div>
  <input type="file" id="imgfile" accept="image/*" hidden>`;
  ['logoMoa', 'planGarde', 'logoMoe'].forEach(showThumb);
}

// ---------- Éditeur de compte rendu ----------
const NAV = [['s-pres', 'Présences'], ['s1', '1 · Administratif'], ['s2', '2 · Diffusion docs'], ['s3', '3 · Entreprises & fournitures'], ['s41', '4.1–4.2 · Généralités'], ['s43', '4.3 · Planning'], ['s44', '4.4 · Travaux effectués'], ['s45', '4.5 · Adaptations'], ['s46', '4.6 · Suite des opérations'], ['s5', '5–8 · Clôture'], ['s-exp', 'Partager / exporter']];

function viewCr() {
  const { ch, cr } = S;
  setTop(`CR n°${cr.numero} — ${ch.affaire}`, `<button class="ic" data-a="backch" aria-label="Retour au chantier">←</button>`, `<button class="p" data-a="exp">Partager</button>`);
  app.innerHTML = `
  <div class="ed"><nav class="nav">${NAV.map(([id, l], i) => `<button data-a="nav" data-s="${id}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</nav>
  <div id="crbody">${crBody()}</div></div>
  <input type="file" id="phcam" accept="image/*" capture="environment" hidden>
  <input type="file" id="phgal" accept="image/*" multiple hidden>
  <button class="p" data-a="fab" style="position:fixed;right:18px;bottom:18px;z-index:30;border-radius:30px;min-height:56px;padding:0 22px;box-shadow:0 6px 18px rgba(0,0,0,.3)">📷 Photo de chantier</button>`;
  hydratePhotos(); growAll();
}
const inp = (path, v, ex = '') => `<input data-b="${path}" value="${esc(v)}" ${ex}>`;
const ta = (path, v, rows = 2, ex = '') => `<textarea data-b="${path}" rows="${rows}" ${ex}>${esc(v)}</textarea>`;

function crBody() {
  const { ch, cr } = S;
  const A = cr.admin || (cr.admin = { os: [], intemperies: '0', demandes: [] });
  let pres = '', last = null;
  for (const o of ch.organismes || []) {
    if (o.categorie !== last) { last = o.categorie; pres += `<tr class="cat"><td colspan="4">${esc(o.categorie)}</td></tr>`; }
    for (const p of o.personnes || []) {
      const pr = cr.presences[p.id] || (cr.presences[p.id] = { s: '', C: true, I: false, D: true });
      pres += `<tr><td><b>${esc(p.nom || '(sans nom)')}</b><div class="muted">${esc((o.adresse || '').split('\n')[0])}</div></td>
      <td class="hm muted">${esc(p.tel)}</td>
      <td><select data-b="presences.${p.id}.s" aria-label="Présence de ${esc(p.nom)}">${[['', '— Non renseigné'], ['P', 'Présent'], ['A', 'Absent'], ['E', 'Absent excusé'], ['R', 'Représenté']].map(([v, l]) => `<option value="${v}" ${pr.s === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td><div class="chips">${['C', 'I', 'D'].map(k => `<button class="chip ${pr[k] ? 'on' : ''}" data-a="chip" data-p="${p.id}" data-k="${k}" title="${{ C: 'Convoqué', I: 'Invité', D: 'Diffusé' }[k]}">${k}</button>`).join('')}</div></td></tr>`;
    }
  }
  const delai = Number(ch.delai) || 0, pas = semainesPassees(ch, cr);
  return `
  <section class="card sect" id="s-pres"><h3 class="sec">Compte rendu n°${cr.numero}</h3>
    <div class="row"><div><label>Date de la réunion</label>${inp('date', cr.date, 'type="date"')}</div><div><label>N° du compte rendu</label>${inp('numero', cr.numero, 'type="number" inputmode="numeric"')}</div></div>
    <h3 class="sec" style="margin-top:18px">Présences</h3>
    ${pres ? `<div class="scroll"><table class="pres"><tr><th>Intervenant</th><th class="hm">Téléphone</th><th>Présence</th><th>C · I · D</th></tr>${pres}</table></div>
    <p class="hint">C : convoqué · I : invité · D : diffusé (reçoit le compte rendu). Un intervenant manque ? <a href="#" data-a="gointer">Ajoutez-le dans l’onglet Intervenants du chantier</a>.</p>`
      : `<p class="muted">Aucun intervenant. <a href="#" data-a="gointer">Ajoutez les intervenants du chantier</a>.</p>`}
  </section>

  <section class="card sect" id="s1"><h3 class="sec">1 - Situation administrative</h3>
    ${(A.os || []).map((o, i) => `<div class="row" style="margin-bottom:8px"><div style="flex:2 1 240px"><label>Ordre de service</label>${inp(`admin.os.${i}.lib`, o.lib)}</div><div><label>Date</label>${inp(`admin.os.${i}.date`, o.date, 'type="date"')}</div><div class="nf"><button class="ic d" data-a="rmrow" data-l="admin.os" data-i="${i}" aria-label="Retirer">✕</button></div></div>`).join('')}
    <div class="row"><div class="nf" style="width:200px"><label>Jours d’intempéries</label>${inp('admin.intemperies', A.intemperies, 'type="number" inputmode="numeric"')}</div><div class="nf"><button class="g" data-a="addos">+ Ordre de service</button></div></div>
    <h3 class="sec" style="margin-top:16px;font-size:15px">Autorisations, demandes ou documents à transmettre</h3>
    ${table('admin.demandes', [['origine', 'Orig.', 70], ['objet', 'Objet'], ['exp', 'Expéditeur'], ['dest', 'Destinataires'], ['faitLe', 'Fait le', 150, 'date'], ['retour', 'Retour et/ou accord']], { origine: 'CR' + cr.numero })}
  </section>

  <section class="card sect" id="s2"><h3 class="sec">2 - Diffusion de documents</h3>
    ${table('diffusion', [['doc', 'Document'], ['origine', 'Origine'], ['mairie', 'Mairie', 60, 'check'], ['cc', 'CC', 50, 'check'], ['moe', 'MOE', 50, 'check'], ['ent', 'Entr.', 50, 'check'], ['autres', 'Autres']])}
  </section>

  <section class="card sect" id="s3"><h3 class="sec">3.1 - Entreprise(s)</h3>
    ${table('entreprises', [['nom', 'Entreprise'], ['effectif', 'Effectif', 100], ['materiel', 'Matériel (ex. 1 pelle, 1 camion)']])}
    <h3 class="sec" style="margin-top:16px">3.2 - Fournitures et matériaux</h3>
    <p class="muted" style="margin:0 0 4px">Pièces et canalisations</p>
    ${table('pieces', [['type', 'Type'], ['marque', 'Marque'], ['ref', 'Référence'], ['date', 'Date fab.', 150, 'date'], ['conf', 'Conf. CCTP', 100, 'on'], ['acc', 'Acceptation', 100, 'on']])}
    <p class="muted" style="margin:10px 0 4px">Matériaux</p>
    ${table('materiaux', [['type', 'Type'], ['qualite', 'Qualité'], ['essais', 'Essais réalisés'], ['par', 'par'], ['conf', 'Conf. CCTP', 100, 'on'], ['acc', 'Acceptation', 100, 'on']])}
    <h3 class="sec" style="margin-top:16px">3.3 - Réception partielle et/ou essais</h3>
    ${table('essais', [['type', 'Ouvrage / infrastructure'], ['date', 'Date', 150, 'date'], ['essais', 'Essais réalisés'], ['par', 'par'], ['conf', 'Conf. CCTP', 100, 'on'], ['acc', 'Acceptation', 100, 'on']])}
  </section>

  <section class="card sect" id="s41"><h3 class="sec">${PT_KEYS.generalites}</h3>${pointsEd('generalites')}
    <h3 class="sec" style="margin-top:18px">${PT_KEYS.preparation}</h3>${pointsEd('preparation')}</section>

  <section class="card sect" id="s43"><h3 class="sec">4.3 - Planning</h3>
    ${ta('planning.texte', cr.planning?.texte, 2)}
    <div class="row" style="margin-top:10px"><div><label>Délai global</label><input value="${delai ? delai + ' semaine(s)' : 'à renseigner dans Infos chantier'}" disabled></div>
    <div><label>Semaines passées (calcul auto, modifiable)</label>${inp('planning.passees', cr.planning?.passees ?? '', `type="number" inputmode="numeric" placeholder="${pas}"`)}</div>
    <div><label>Restant</label><input id="restant" value="${delai ? Math.max(0, delai - pas) : ''}" disabled></div></div>
    ${delai ? `<div class="prog" style="margin-top:10px"><i id="progbar" style="width:${Math.min(100, 100 * pas / delai)}%"></i></div>` : ''}
  </section>

  <section class="card sect" id="s44"><h3 class="sec">${PT_KEYS.travaux}</h3>${pointsEd('travaux')}</section>
  <section class="card sect" id="s45"><h3 class="sec">4.5 - Adaptations de chantier</h3>
    ${table('adaptations', [['quoi', 'Quoi ? Objet de la modification'], ['pourquoi', 'Pourquoi ? Cause(s)'], ['qui', 'Validé par qui ?'], ['date', 'Date', 150, 'date']])}</section>
  <section class="card sect" id="s46"><h3 class="sec">${PT_KEYS.suite}</h3>${pointsEd('suite')}</section>

  <section class="card sect" id="s5"><h3 class="sec">5 à 8 - Clôture</h3>
    <label>5 - Rédacteur du compte rendu</label>${inp('redacteur', cr.redacteur)}
    <label style="margin-top:10px">6 - Congés</label>${ta('conges', cr.conges, 1)}
    <label style="margin-top:10px">7 - Prochaine réunion</label>${ta('prochaine', cr.prochaine, 2)}
    <p class="hint">8 - Validation : texte fixe défini dans les infos du chantier.</p>
  </section>

  <section class="card sect" id="s-exp"><h3 class="sec">Partager / exporter</h3>
    ${exportButtons()}
    <div class="addbar" style="margin-top:18px"><button class="d" data-a="delcr">Supprimer ce compte rendu</button></div>
  </section>
  <div style="height:90px"></div>`;
}
function exportButtons() {
  return `<div class="addbar">
    <button class="b" data-a="sharepdf">Partager le PDF (OneDrive, Outlook…)</button>
    <button class="g" data-a="dlpdf">Télécharger le PDF</button>
    <button class="g" data-a="dldocx">Télécharger le Word</button>
    <button class="g" data-a="preview">Aperçu</button>
  </div>
  <div class="addbar"><button class="g" data-a="copymails">Copier les adresses de diffusion</button><button class="g" data-a="mailto">Préparer l’e-mail de diffusion</button></div>
  <p class="hint">Pour Outlook : « Partager le PDF » → Outlook joint le fichier, puis collez les adresses de diffusion copiées dans « À ». Pour OneDrive : choisissez OneDrive dans la liste de partage et le dossier du chantier.</p>`;
}

function table(path, cols, defaults = {}) {
  const rows = getPath(S.cr, path) || [];
  const cell = (r, i, [k, , w, t]) => {
    const p = `${path}.${i}.${k}`;
    if (t === 'check') return `<td style="text-align:center"><input type="checkbox" data-b="${p}" ${r[k] ? 'checked' : ''} style="width:26px;min-height:26px"></td>`;
    if (t === 'on') return `<td><select data-b="${p}">${['', 'oui', 'non'].map(v => `<option ${r[k] === v ? 'selected' : ''}>${v}</option>`).join('')}</select></td>`;
    return `<td>${inp(p, r[k], t === 'date' ? 'type="date"' : '')}</td>`;
  };
  return `<div class="scroll"><table class="tbl" style="min-width:${Math.max(520, cols.length * 120)}px">
    <tr>${cols.map(([, l, w]) => `<th ${w ? `style="width:${w}px"` : ''}>${esc(l)}</th>`).join('')}<th style="width:44px"></th></tr>
    ${rows.map((r, i) => `<tr>${cols.map(c => cell(r, i, c)).join('')}<td><button class="ic d" data-a="rmrow" data-l="${path}" data-i="${i}" aria-label="Retirer la ligne">✕</button></td></tr>`).join('')}
  </table></div><button class="g" data-a="addrow" data-l="${path}" data-def='${esc(JSON.stringify(defaults))}' style="margin-top:6px">+ Ligne</button>`;
}
function pointsEd(key) {
  const list = S.cr[key] || (S.cr[key] = []);
  return `<div id="pts-${key}">${list.map((p, i) => `
  <div class="pt ${p.imp ? 'imp' : ''}" id="pt-${p.id}">
    <div class="org">${inp(`${key}.${i}.origine`, p.origine, 'aria-label="Origine du point" placeholder="—"')}</div>
    <div>${ta(`${key}.${i}.texte`, p.texte, 2, 'placeholder="Saisir le point…"')}
      <div class="ph" data-k="${key}" data-i="${i}">${(p.photos || []).map((r, j) => `<figure class="x"><img data-ph="${r.id}" alt=""><button data-a="rmph" data-k="${key}" data-i="${i}" data-j="${j}" aria-label="Retirer la photo">✕</button><figcaption>${inp(`${key}.${i}.photos.${j}.legende`, r.legende, 'placeholder="Légende"')}</figcaption></figure>`).join('')}</div>
      <div class="acts">
        <button data-a="addph" data-k="${key}" data-i="${i}" data-cam="1">📷 Photo</button>
        <button data-a="addph" data-k="${key}" data-i="${i}">🖼 Galerie</button>
        <button data-a="imp" data-k="${key}" data-i="${i}" style="color:var(--rouge)">${p.imp ? 'Retirer l’alerte' : '! Point important'}</button>
        <button data-a="ptup" data-k="${key}" data-i="${i}" aria-label="Monter le point">↑ Monter</button>
        <button class="d" data-a="rmpt" data-k="${key}" data-i="${i}">✕ Supprimer</button>
      </div></div>
    </div>`).join('')}</div>
  <div class="addbar"><button class="g" data-a="addpt" data-k="${key}">+ Point</button>${key === 'travaux' && (S.cr.suite || []).length ? `<button class="g" data-a="fromsuite">Reprendre la « suite des opérations »</button>` : ''}</div>`;
}
const phURLs = new Map();
async function hydratePhotos(root = document) {
  for (const im of root.querySelectorAll('img[data-ph]')) {
    const id = im.dataset.ph;
    if (!phURLs.has(id)) { const p = await Store.get('photos', id); if (p) phURLs.set(id, URL.createObjectURL(p.blob)); }
    if (phURLs.has(id)) im.src = phURLs.get(id);
  }
}
const grow = t => { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; };
function growAll() { document.querySelectorAll('.pt textarea').forEach(grow); }
function rerender(keepScroll = true) {
  const y = scrollY; $('#crbody').innerHTML = crBody(); hydratePhotos(); growAll(); if (keepScroll) scrollTo(0, y);
}

// ---------- Photos ----------
let phTarget = null;
function pickPhoto(key, i, cam) { phTarget = { key, i }; const el = $(cam ? '#phcam' : '#phgal'); el.value = ''; el.click(); }
async function onPhotos(files) {
  if (!files.length || !phTarget) return;
  const b = busy('Ajout de la photo…');
  try {
    let { key, i } = phTarget;
    if (i === 'new') { S.cr[key].push(pt('CR' + S.cr.numero)); i = S.cr[key].length - 1; }
    const p = S.cr[key][i];
    for (const f of files) { const id = await savePhoto(f); (p.photos || (p.photos = [])).push({ id, legende: '' }); }
    dirty('cr'); await flush(); rerender();
    const el = document.getElementById('pt-' + p.id);
    if (el) { el.scrollIntoView({ block: 'center' }); if (phTarget.i === 'new') el.querySelector('textarea')?.focus(); }
  } catch (e) { toast('Photo non ajoutée : ' + e.message, 5000); }
  finally { b.close(); }
}

// ---------- Exports ----------
async function getPdf(ch, cr) { await flush(); return buildPdf(ch, cr); }
async function shareCr(ch, cr) {
  const b = busy('Préparation du PDF…');
  try {
    const blob = await getPdf(ch, cr);
    b.close();
    const r = await shareFile(blob, crFileBase(ch, cr) + '.pdf', crTitle(cr), `${ch.affaire} — ${crTitle(cr)}`);
    if (r === 'downloaded') toast('Partage indisponible sur cet appareil : PDF téléchargé.');
  } catch (e) { b.close(); toast('Erreur PDF : ' + e.message, 6000); console.error(e); }
}

async function backup() {
  const b = busy('Préparation de la sauvegarde…');
  try {
    const photos = [];
    for (const p of await Store.all('photos')) photos.push({ id: p.id, w: p.w, h: p.h, data: await blobToDataURL(p.blob) });
    const data = { app: 'cr-chantier', version: 1, date: new Date().toISOString(), chantiers: await Store.all('chantiers'), crs: await Store.all('crs'), photos };
    downloadBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), `Sauvegarde CR chantier ${todayISO()}.json`);
    toast('Sauvegarde téléchargée : rangez-la sur OneDrive.');
  } finally { b.close(); }
}
async function restore(file) {
  const b = busy('Restauration…');
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'cr-chantier') throw new Error('fichier non reconnu');
    for (const p of d.photos) await Store.put('photos', { id: p.id, w: p.w, h: p.h, blob: dataURLtoBlob(p.data) });
    for (const c of d.chantiers) await Store.put('chantiers', c);
    for (const c of d.crs) await Store.put('crs', c);
    toast(`${d.chantiers.length} chantier(s) et ${d.crs.length} CR restaurés.`);
    route();
  } catch (e) { toast('Restauration impossible : ' + e.message, 5000); }
  finally { b.close(); }
}

// ---------- Événements ----------
document.addEventListener('input', e => {
  const t = e.target;
  if (t.matches('.pt textarea')) grow(t);
  if (t.dataset.b && S.cr) {
    let v = t.type === 'checkbox' ? t.checked : t.value;
    if (t.dataset.b === 'numero') v = Number(v) || S.cr.numero;
    setPath(S.cr, t.dataset.b, v); dirty('cr');
    if (t.dataset.b === 'planning.passees' || t.dataset.b === 'date') {
      const d = Number(S.ch.delai) || 0, p = semainesPassees(S.ch, S.cr);
      if ($('#restant')) $('#restant').value = d ? Math.max(0, d - p) : '';
      if ($('#progbar')) $('#progbar').style.width = Math.min(100, 100 * p / d) + '%';
    }
  } else if (t.dataset.cb && S.ch) {
    setPath(S.ch, t.dataset.cb, t.value); dirty('ch');
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'phcam' || t.id === 'phgal') onPhotos([...t.files]);
  if (t.id === 'restorefile' && t.files[0]) restore(t.files[0]);
  if (t.id === 'imgfile' && t.files[0] && imgKey) {
    savePhoto(t.files[0]).then(id => { S.ch[imgKey] = id; dirty('ch'); flush(); tabInfos(); });
  }
  if (t.dataset.cb?.endsWith('categorie')) tabInter();
});
let imgKey = null;
// Garde la pastille "Enregistré" à jour quand on quitte un écran
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  const a = el.dataset.a, d = el.dataset;
  if (el.tagName === 'A') e.preventDefault();
  const cr = S.cr, ch = S.ch;
  switch (a) {
    case 'home': go('#/'); break;
    case 'open': S.tab = 'crs'; go('#/c/' + d.id); break;
    case 'newch': { const c = newChantier(); await Store.put('chantiers', c); S.tab = 'infos'; go('#/c/' + c.id); break; }
    case 'backup': backup(); break;
    case 'restore': $('#restorefile').click(); break;
    case 'tab': await flush(); S.tab = d.t; viewChantier(); break;
    case 'opencr': if (!e.target.closest('[data-a="sharecr"]')) go('#/r/' + d.id); break;
    case 'sharecr': { e.stopPropagation(); const c = await Store.get('crs', d.id); shareCr(ch, c); break; }
    case 'newcr': {
      const prev = S.crs[0];
      if (!prev) { const c = newCr(ch, null); await Store.put('crs', c); go('#/r/' + c.id); break; }
      const opts = [['admin', 'Situation administrative (OS, demandes)'], ['generalites', 'Généralités'], ['preparation', 'Préparation de chantier'], ['travaux', 'Travaux effectués'], ['suite', 'Suite des opérations']];
      modal(`<h3 class="sec">Nouveau compte rendu n°${prev.numero + 1}</h3><p class="muted" style="margin-top:0">Daté d’aujourd’hui (${frDate(todayISO())}). Les intervenants, entreprises et tableaux sont repris du CR n°${prev.numero}. Reprendre aussi les points de :</p>
        ${opts.map(([k, l]) => `<label style="display:flex;gap:10px;align-items:center;font-size:16px;color:inherit;margin:8px 0"><input type="checkbox" data-keep="${k}" checked style="width:24px;min-height:24px">${l}</label>`).join('')}
        <p class="hint">Les points repris gardent leur origine (CR${prev.numero}…) ; les photos ne sont pas reprises.</p>
        <div class="addbar" style="justify-content:flex-end"><button class="g" data-r="0">Annuler</button><button class="p" data-r="1">Créer le CR</button></div>`,
        async (ev, m) => {
          const bt = ev.target.closest('[data-r]'); if (!bt) return;
          if (bt.dataset.r === '1') {
            const keep = {}; m.querySelectorAll('[data-keep]').forEach(c => keep[c.dataset.keep] = c.checked);
            const c = newCr(ch, prev, keep); await Store.put('crs', c); m.remove(); go('#/r/' + c.id);
          } else m.remove();
        });
      break;
    }
    case 'sharefolder': {
      const b = busy('Préparation des PDF…');
      try {
        const files = [];
        for (const c of [...S.crs].sort((x, y) => x.numero - y.numero)) { b.set(`PDF du CR n°${c.numero}…`); files.push(new File([await buildPdf(ch, c)], crFileBase(ch, c) + '.pdf', { type: 'application/pdf' })); }
        b.close();
        if (navigator.canShare?.({ files })) { try { await navigator.share({ files, title: ch.affaire, text: `${ch.affaire} — comptes rendus de chantier` }); } catch (er) { } }
        else { files.forEach(f => downloadBlob(f, f.name)); toast('Partage indisponible : PDF téléchargés.'); }
      } catch (er) { b.close(); toast('Erreur : ' + er.message, 5000); }
      break;
    }
    case 'zipfolder': {
      const b = busy('Création du dossier…');
      try { const z = await buildFolderZip(ch, S.crs, t => b.set('Préparation : ' + t)); downloadBlob(z, `${ch.dossier ? ch.dossier + ' - ' : ''}${ch.affaire}.zip`.replace(/[\\/:*?"<>|]/g, '')); toast('Dossier téléchargé (.zip).'); }
      catch (er) { toast('Erreur : ' + er.message, 5000); } finally { b.close(); }
      break;
    }
    case 'delch': if (await ask(`Supprimer le chantier « ${ch.affaire} » et ses ${S.crs.length} compte(s) rendu(s) ? Cette action est définitive.`)) {
      for (const c of S.crs) await Store.del('crs', c.id); await Store.del('chantiers', ch.id); go('#/');
    } break;
    // Intervenants
    case 'addorg': ch.organismes.push({ id: uid(), categorie: CATS[3], adresse: '', personnes: [] }); dirty('ch'); tabInter(); break;
    case 'delorg': if (await ask('Supprimer cet organisme et ses représentants ?')) { ch.organismes.splice(+d.i, 1); dirty('ch'); tabInter(); } break;
    case 'orgup': case 'orgdown': { const i = +d.i, j = a === 'orgup' ? i - 1 : i + 1; if (j < 0 || j >= ch.organismes.length) break; [ch.organismes[i], ch.organismes[j]] = [ch.organismes[j], ch.organismes[i]]; dirty('ch'); tabInter(); break; }
    case 'addpers': ch.organismes[+d.i].personnes.push({ id: uid(), nom: '', tel: '', email: '' }); dirty('ch'); tabInter(); document.querySelectorAll(`[data-cb^="organismes.${d.i}.personnes"][data-cb$=".nom"]`).forEach((x, k, all) => k === all.length - 1 && x.focus()); break;
    case 'delpers': ch.organismes[+d.i].personnes.splice(+d.j, 1); dirty('ch'); tabInter(); break;
    case 'pickimg': imgKey = d.k; $('#imgfile').value = ''; $('#imgfile').click(); break;
    case 'rmimg': ch[d.k] = null; dirty('ch'); tabInfos(); break;
    case 'gointer': await flush(); S.tab = 'inter'; go('#/c/' + ch.id); break;
    // Éditeur CR
    case 'backch': await flush(); S.tab = 'crs'; go('#/c/' + ch.id); break;
    case 'nav': document.getElementById(d.s)?.scrollIntoView({ behavior: 'smooth' }); document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b === el)); break;
    case 'exp': document.getElementById('s-exp').scrollIntoView({ behavior: 'smooth' }); break;
    case 'chip': { const p = cr.presences[d.p]; p[d.k] = !p[d.k]; el.classList.toggle('on', p[d.k]); dirty('cr'); break; }
    case 'addos': cr.admin.os.push({ lib: `OS n°${cr.admin.os.length + 1} : `, date: '' }); dirty('cr'); rerender(); break;
    case 'addrow': { const l = getPath(cr, d.l) || []; l.push(JSON.parse(d.def || '{}')); setPath(cr, d.l, l); dirty('cr'); rerender(); break; }
    case 'rmrow': getPath(cr, d.l).splice(+d.i, 1); dirty('cr'); rerender(); break;
    case 'addpt': { const p = pt('CR' + cr.numero); cr[d.k].push(p); dirty('cr'); rerender(); document.querySelector(`#pt-${p.id} textarea`)?.focus(); break; }
    case 'rmpt': { const p = cr[d.k][+d.i]; if ((p.texte || (p.photos || []).length) && !await ask('Supprimer ce point' + ((p.photos || []).length ? ' et ses photos' : '') + ' ?')) break; cr[d.k].splice(+d.i, 1); dirty('cr'); rerender(); break; }
    case 'ptup': { const i = +d.i, l = cr[d.k]; if (i > 0) { [l[i - 1], l[i]] = [l[i], l[i - 1]]; dirty('cr'); rerender(); } break; }
    case 'imp': { const p = cr[d.k][+d.i]; p.imp = !p.imp; dirty('cr'); rerender(); break; }
    case 'fromsuite': { for (const p of cr.suite) cr.travaux.push({ ...p, id: uid(), photos: [] }); dirty('cr'); rerender(); toast('Points de la suite des opérations ajoutés aux travaux effectués.'); break; }
    case 'addph': pickPhoto(d.k, +d.i, !!d.cam); break;
    case 'fab': pickPhoto('travaux', 'new', true); break;
    case 'rmph': cr[d.k][+d.i].photos.splice(+d.j, 1); dirty('cr'); rerender(); break;
    case 'sharepdf': shareCr(ch, cr); break;
    case 'dlpdf': { const b = busy('Préparation du PDF…'); try { downloadBlob(await getPdf(ch, cr), crFileBase(ch, cr) + '.pdf'); } catch (er) { toast('Erreur : ' + er.message, 5000); } finally { b.close(); } break; }
    case 'dldocx': { const b = busy('Préparation du Word…'); try { await flush(); downloadBlob(await buildDocx(ch, cr), crFileBase(ch, cr) + '.docx'); toast('Word téléchargé dans « Téléchargements ».'); } catch (er) { toast('Erreur : ' + er.message, 5000); console.error(er); } finally { b.close(); } break; }
    case 'preview': {
      await flush(); const pv = $('#apercu'); const { html, urls } = await buildPreview(ch, cr);
      pv.innerHTML = html; pv.hidden = false; app.hidden = true; topbar.hidden = true; scrollTo(0, 0);
      pv.onclick = ev => {
        if (ev.target.id === 'pv-print') print();
        if (ev.target.id === 'pv-close') { pv.hidden = true; pv.innerHTML = ''; app.hidden = false; topbar.hidden = false; urls.forEach(URL.revokeObjectURL); document.getElementById('s-exp')?.scrollIntoView(); }
      };
      break;
    }
    case 'copymails': {
      const m = diffusionEmails(ch, cr).join('; ');
      if (!m) { toast('Aucun destinataire coché « D ».'); break; }
      try { await navigator.clipboard.writeText(m); toast(`${m.split(';').length} adresse(s) copiée(s).`); }
      catch { modal(`<label>Adresses de diffusion</label><textarea rows="5" readonly>${esc(m)}</textarea>`); }
      break;
    }
    case 'mailto': {
      const to = diffusionEmails(ch, cr).join(';');
      const sub = `${ch.affaire} - ${crTitle(cr)}`;
      const body = `Bonjour,\n\nVeuillez trouver ci-joint le compte rendu de la réunion de chantier n°${cr.numero} du ${frDate(cr.date)}.\n\n${cr.prochaine || ''}\n\nCordialement,\n${cr.redacteur || ch.redacteur || ''}`;
      location.href = `mailto:${encodeURIComponent(to).replace(/%3B/g, ';').replace(/%40/g, '@')}?subject=${encodeURIComponent(sub)}&body=${encodeURIComponent(body)}`;
      toast('Pensez à joindre le PDF (bouton « Partager le PDF »).', 4000);
      break;
    }
    case 'delcr': if (await ask(`Supprimer le CR n°${cr.numero} ? Cette action est définitive.`)) { await Store.del('crs', cr.id); S.cr = null; S.tab = 'crs'; go('#/c/' + ch.id); } break;
  }
});

// Surligne la rubrique visible dans le menu latéral
addEventListener('scroll', () => {
  if (!S.cr) return;
  let cur = null;
  for (const [id] of NAV) { const s = document.getElementById(id); if (s && s.getBoundingClientRect().top < 140) cur = id; }
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.s === cur));
}, { passive: true });

// ---------- Démarrage ----------
(async () => {
  try { await navigator.storage?.persist?.(); } catch { }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
  route();
})();
