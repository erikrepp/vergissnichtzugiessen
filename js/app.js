(() => {
  const L = Logik, $ = s => document.querySelector(s);
  const K = window.KONFIG || {};
  const url = (K.supabaseUrl || '').trim().replace(/\/(rest\/v1\/?)?$/, ''), key = (K.supabaseKey || '').trim();
  const S = url && key ? SupabaseSpeicher(url, key) : TestSpeicher();

  // Texte aus der Datenbank immer maskieren, bevor sie ins HTML kommen.
  const h = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const svg = (d, g = 19) => `<svg aria-hidden="true" width="${g}" height="${g}" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  const I = {
    kalender: 'M4 9h16M8 3v4M16 3v4M6 5h12a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2z',
    pflanzen: 'M12 21v-9M12 13c-5 0-8-3-8-8 5 0 8 3 8 8zM12 11c0-4 3-7 8-7 0 5-3 8-8 8',
    haushalt: 'M4 11l8-7 8 7v8a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z',
    links: 'M15 5l-7 7 7 7', rechts: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', haken: 'M5 12.5l4.5 4.5L19 7.5'
  };
  const PLATZHALTER = 'bilder/keim.svg';

  let d = null, fotos = {}, einladung = '';
  const z = { ansicht: 'kalender', modus: 'monat', wahl: L.heute(), monat: L.heute().slice(0, 7), tag: L.heute() };

  // ------------------------------------------------------------ Hilfen

  let hinweisUhr;
  function hinweis(text, aktion, tun) {
    const e = $('#hinweis');
    e.innerHTML = `<span>${h(text)}</span>${aktion ? `<button>${h(aktion)}</button>` : ''}`;
    if (aktion) e.querySelector('button').onclick = () => { zu(); tun(); };
    const zu = () => { try { e.hidePopover(); } catch { e.style.display = 'none'; } };
    try { if (e.matches(':popover-open')) e.hidePopover(); e.showPopover(); } catch { e.style.display = 'flex'; }
    clearTimeout(hinweisUhr);
    hinweisUhr = setTimeout(zu, aktion ? 6000 : 4500);
  }
  function frage(titel, text, knopf) {
    const e = $('#frage');
    e.innerHTML = `<form method="dialog"><h2 id="frageTitel">${h(titel)}</h2><p>${h(text)}</p>
      <div class="knoepfe"><button class="neben" value="">Abbrechen</button><button class="haupt gefahr" value="ja">${h(knopf)}</button></div></form>`;
    e.returnValue = '';
    e.showModal();
    return new Promise(ja => e.onclose = () => ja(e.returnValue === 'ja'));
  }
  const person = id => id === d.ich ? 'dir' : d.mitglieder.find(m => m.user_id === id)?.name || 'jemandem';
  const bild = p => `<img class="bild" src="${h((p.foto && fotos[p.foto]) || PLATZHALTER)}" alt="" loading="lazy">`;
  const klein = t => t.charAt(0).toLowerCase() + t.slice(1);
  const gross = t => t.charAt(0).toUpperCase() + t.slice(1);
  function wann(t) {
    const n = L.abstand(L.heute(), t);
    return n === 0 ? 'heute' : n === 1 ? 'morgen' : n === -1 ? 'gestern' : 'am ' + L.format(t, { day: 'numeric', month: 'long' });
  }

  // -------------------------------------------------------------- Laden

  let nochmal = false, laeuft = false;
  async function laden() {
    if (laeuft) { nochmal = true; return; }
    laeuft = true;
    try {
      do {
        nochmal = false;
        const neu = await S.laden();
        if (!neu) { d = null; return tuer(); }
        const u = await S.fotoUrls([...new Set(neu.pflanzen.map(p => p.foto).filter(Boolean))]).catch(() => ({}));
        if (!nochmal) { d = neu; fotos = u; }
      } while (nochmal);
      zeigen();
    } finally { laeuft = false; }
  }
  const neuLaden = () => laden().catch(e => hinweis(e.message));
  let warte;
  const spaeterLaden = () => { clearTimeout(warte); warte = setTimeout(neuLaden, 250); };

  // Ändert sofort die Anzeige und speichert danach. Bei Fehlern gilt wieder der gespeicherte Stand.
  async function sofort(aendern, speichern) {
    aendern(); zeigen();
    try { await speichern(); await neuLaden(); return true; } catch (e) { hinweis(e.message); neuLaden(); return false; }
  }

  // ----------------------------------------------------------- Anzeige

  function zeigen() {
    $('#laden').hidden = true; $('#tuer').hidden = true; $('#app').hidden = false;
    const aktiv = document.activeElement?.dataset?.k;
    const jetzt = L.heute();
    if (z.tag !== jetzt) { if (z.wahl === z.tag) { z.wahl = jetzt; z.monat = jetzt.slice(0, 7); } z.tag = jetzt; }
    const l = L.letzte(d.giessungen), offen = d.pflanzen.filter(p => L.faellig(p, l[p.id]) <= jetzt).length;
    $('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor;
    document.title = (offen ? `(${offen}) ` : '') + 'VergissNichtZuGießen';

    $('#nav').innerHTML = [['kalender', 'Kalender', offen, 'fällig'], ['pflanzen', 'Pflanzen', d.pflanzen.length, 'Pflanzen'], ['haushalt', 'Haushalt', 0, '']]
      .map(([id, name, zahl, was]) => `<button data-ansicht="${id}" data-k="n${id}" ${z.ansicht === id ? 'aria-current="page"' : ''}>${svg(I[id])}${name}${zahl ? `<span class="zahl" aria-label="${zahl} ${was}">${zahl}</span>` : ''}</button>`).join('');
    const andere = d.mitglieder.filter(m => m.user_id !== d.ich);
    $('#hausKarte').innerHTML = `<span class="gesichter" aria-hidden="true">${d.mitglieder.slice(0, 3).map(gesicht).join('')}</span>
      <span><b>${h(d.haushalt.name)}</b><span class="matt">${S.test ? 'Testmodus' : andere.length ? 'Du und ' + h(andere.map(m => m.name).join(', ')) : 'Nur du'}</span></span>`;

    ({ kalender, pflanzen, haushalt })[z.ansicht](jetzt, l);
    if (aktiv && document.activeElement === document.body) document.querySelector(`[data-k="${CSS.escape(aktiv)}"]`)?.focus({ preventScroll: true });
  }
  const gesicht = m => `<span class="gesicht ${m.user_id === d.ich ? 'ich' : ''}">${h([...m.name][0]?.toUpperCase())}</span>`;
  const neuKnopf = `<button class="haupt" data-neu aria-label="Pflanze anlegen">${svg(I.plus, 17)}<span>Pflanze</span></button>`;

  function kalender(jetzt) {
    const woche = z.modus === 'woche', erster = z.monat + '-01';
    const letzter = L.plus(L.plus(erster, 31).slice(0, 7) + '-01', -1);
    const von = woche ? L.montag(z.wahl) : L.montag(erster), bis = L.plus(woche ? von : L.montag(letzter), 6);
    const titel = L.format(woche ? L.plus(von, 3) : erster, { month: 'long', year: 'numeric' });
    const k = L.kalender(d.pflanzen, d.giessungen, von < jetzt ? von : jetzt, L.plus(bis > jetzt ? bis : jetzt, 60), jetzt);

    $('#kopf').innerHTML = `<h1>${titel}</h1><div class="pfeile">
      <button data-blaettern="-1" data-k="bl" aria-label="Zurück">${svg(I.links)}</button><button class="heuteKnopf" data-heute data-k="he">Heute</button>
      <button data-blaettern="1" data-k="br" aria-label="Weiter">${svg(I.rechts)}</button></div>
      <div class="reiter">${['monat', 'woche'].map(m => `<button data-modus="${m}" data-k="m${m}" aria-pressed="${z.modus === m}">${gross(m)}</button>`).join('')}</div>${neuKnopf}`;

    if (!d.pflanzen.length) return leer();

    let tage = '';
    for (let t = von; t <= bis; t = L.plus(t, 1)) {
      const e = k[t] || [], aussen = !woche && t.slice(0, 7) !== z.monat;
      tage += `<div class="tag ${t === jetzt ? 'heute' : ''} ${t === z.wahl ? 'wahl' : ''} ${aussen ? 'aussen' : ''}" data-tag="${t}">
        <button class="nr" data-k="t${t}" aria-label="${L.format(t, { weekday: 'long', day: 'numeric', month: 'long' })}, ${e.length} ${e.length === 1 ? 'Eintrag' : 'Einträge'}" ${t === z.wahl ? 'aria-current="date"' : ''}>${+t.slice(8)}</button>
        <div class="punkte">${e.map(x => `<button class="pille ${x.art}" style="--f:var(--p${+x.pflanze.farbe})" ${haken(x, t)} data-k="p${t}${x.pflanze.id}" title="${h(x.pflanze.name)}"><i></i><span>${h(x.pflanze.name)}</span></button>`).join('')}</div></div>`;
    }

    const gruppen = [], langesDatum = t => gross(L.format(t, { weekday: 'long', day: 'numeric', month: 'long' }));
    if (z.wahl === jetzt) {
      // Direkt aus den Pflanzen, damit auch lange Überfälliges erscheint.
      const l = L.letzte(d.giessungen);
      const spaet = d.pflanzen.map(p => [{ art: 'ueberfaellig', pflanze: p }, L.faellig(p, l[p.id])]).filter(([, t]) => t < jetzt).sort((x, y) => x[1].localeCompare(y[1]));
      if (spaet.length) gruppen.push(['Überfällig', spaet, 'rot']);
      const heute = (k[jetzt] || []).map(x => [x, jetzt]);
      if (heute.length) gruppen.push(['Heute', heute]);
      Object.keys(k).filter(t => t > jetzt).sort().slice(0, 2).forEach(t => gruppen.push([langesDatum(t), k[t].map(x => [x, t])]));
    } else if (k[z.wahl]) gruppen.push([langesDatum(z.wahl), k[z.wahl].map(x => [x, z.wahl])]);

    const fertig = z.wahl === jetzt && !gruppen.some(g => g[0] === 'Überfällig' || g[0] === 'Heute');
    $('#inhalt').innerHTML = `<div class="kal"><section class="monat" aria-label="Kalender">
      <div class="wtage" aria-hidden="true">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(t => `<span>${t}</span>`).join('')}</div><div class="tage">${tage}</div></section>
      <section class="liste" aria-label="Aufgaben">
      ${fertig ? '<p class="matt">Heute muss nichts gegossen werden.</p>' : ''}
      ${gruppen.map(([t, e, c]) => `<div class="gruppe"><h2 class="${c || ''}">${t}</h2><div>${e.map(([x, tag]) => aufgabe(x, tag, jetzt)).join('')}</div></div>`).join('')}
      ${z.wahl !== jetzt && !k[z.wahl] ? `<p class="matt">${langesDatum(z.wahl)}: Es ist nichts zu gießen.</p>` : ''}
      ${z.wahl !== jetzt ? '<button class="zurueck" data-heute>Zurück zu heute</button>' : ''}</section></div>`;
  }
  const haken = (x, t) => `data-giessen="${h(x.pflanze.id)}" data-am="${t}" aria-pressed="${x.art === 'gegossen'}"`;
  function aufgabe(x, tag, jetzt) {
    const p = x.pflanze, ort = p.standort ? p.standort + ', ' : '';
    let sub = ort + klein(L.intervallText(p));
    if (!p.standort) sub = L.intervallText(p);
    if (x.art === 'gegossen') sub = 'Gegossen von ' + person(x.giessung.von);
    if (x.art === 'ueberfaellig') sub = 'Seit ' + (L.abstand(tag, jetzt) < 7 ? L.format(tag, { weekday: 'long' }) : L.format(tag, { day: 'numeric', month: 'long' })) + (p.standort ? ', ' + p.standort : '');
    return `<button class="aufgabe ${x.art}" style="--f:var(--p${+p.farbe})" ${haken(x, tag)} data-k="a${tag}${p.id}"><span class="kreis">${svg(I.haken, 14)}</span><div><b>${h(p.name)}</b><small>${h(sub)}</small></div>${bild(p)}</button>`;
  }
  function leer() {
    $('#inhalt').innerHTML = `<div class="leer"><img class="bild" src="${PLATZHALTER}" alt=""><h2>Noch keine Pflanzen</h2><p>Lege deine erste Pflanze an. Danach zeigt dir der Kalender, wann sie Wasser braucht.</p>
      <div class="knoepfe"><button class="haupt" data-neu>Pflanze anlegen</button>${S.test ? '<button class="neben" data-beispiele>Beispiele laden</button>' : ''}</div></div>`;
  }

  function pflanzen(jetzt, l) {
    $('#kopf').innerHTML = `<h1>Meine Pflanzen</h1>${neuKnopf}`;
    if (!d.pflanzen.length) return leer();
    $('#inhalt').innerHTML = `<div class="karten">${[...d.pflanzen].sort((a, b) => a.name.localeCompare(b.name, 'de')).map(p => {
      const n = L.faellig(p, l[p.id]), spaet = n < jetzt;
      return `<button class="karte" data-bearbeiten="${h(p.id)}" data-k="k${h(p.id)}" style="--f:var(--p${+p.farbe})">${bild(p)}<div><b>${h(p.name)}</b>
        <small>${p.standort ? h(p.standort) + '<br>' : ''}<i class="marke2"></i>${L.intervallText(p)}<span class="termin ${spaet ? 'rot' : ''}">${spaet ? 'Überfällig' : n === jetzt ? 'Heute fällig' : 'Wieder ' + wann(n)}</span></small></div></button>`;
    }).join('')}</div>`;
  }

  function haushalt() {
    const thema = document.documentElement.dataset.theme || '';
    const lokal = location.protocol === 'file:' || /^(localhost|127\.|\[::1\])/.test(location.hostname);
    const namen = Object.fromEntries(d.pflanzen.map(p => [p.id, p.name]));
    const zuletzt = d.giessungen.filter(g => namen[g.pflanze_id]).sort((a, b) => b.datum.localeCompare(a.datum) || String(b.erstellt_am).localeCompare(String(a.erstellt_am))).slice(0, 8);
    $('#kopf').innerHTML = `<h1>${h(d.haushalt.name)}</h1><button class="neben" data-umbenennen="haushalt">Umbenennen</button>`;
    $('#inhalt').innerHTML = `<div class="haus">
      <section><h2>Mitglieder</h2><div class="tafel">${d.mitglieder.map(m => `<div class="zeile">${gesicht(m)}<b>${h(m.name)}</b>${m.user_id === d.ich ? '<button class="neben" data-umbenennen="ich">Name ändern</button>' : ''}</div>`).join('')}</div></section>
      <section><h2>Jemanden einladen</h2>${S.test
        ? '<p>Das geht, sobald Supabase eingerichtet ist. Die Schritte stehen in der Datei LIESMICH.md.</p>'
        : `<p>Der Link gilt sieben Tage und für genau eine Person. Wer ihn nutzt, kann alle Pflanzen sehen, bearbeiten und löschen.</p>
          ${einladung ? `<button class="haupt" data-kopieren>Link kopieren</button><input class="linkfeld" readonly aria-label="Einladungslink" value="${h(einladung)}">` : '<button class="haupt" data-einladen>Einladungslink erstellen</button>'}
          ${lokal ? '<div class="notiz">Solange die App nur auf deinem Rechner läuft, funktioniert der Link auch nur hier. Zum Testen kannst du ihn in einem privaten Fenster öffnen.</div>' : ''}`}</section>
      <section><h2>Zuletzt gegossen</h2>${zuletzt.length ? `<div class="tafel">${zuletzt.map(g => `<div class="zeile"><b>${h(namen[g.pflanze_id])}</b><span class="matt">von ${h(person(g.von))}</span><span class="matt">${wann(g.datum).replace(/^am /, '')}</span></div>`).join('')}</div>` : '<p>Noch nichts abgehakt.</p>'}</section>
      <section><h2>Einstellungen</h2><div class="tafel" style="padding-block:14px"><div class="reiter" role="group" aria-label="Darstellung">${[['', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([id, n]) => `<button data-thema="${id}" data-k="th${id}" aria-pressed="${thema === id}">${n}</button>`).join('')}</div></div>
        ${S.test ? `<div class="notiz">Testmodus: Alles ist nur in diesem Browser gespeichert.</div><button class="loeschen" data-leeren>Testdaten löschen</button>`
          : `<div class="knoepfe" style="justify-content:flex-start;margin-top:14px"><button class="neben" data-passwort>Passwort ändern</button><button class="neben" data-abmelden>Abmelden</button></div>`}</section></div>`;
  }

  // ---------------------------------------------------- Pflanze bearbeiten

  let f = null;
  function formular(p) {
    const e = $('#blatt'), neu = !p, l = p && L.letzte(d.giessungen)[p.id];
    const frei = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [d.pflanzen.filter(x => x.farbe === i).length, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][1];
    f = p ? { ...p } : { name: '', standort: '', beschreibung: '', foto: null, intervall: 1, einheit: 'wochen', farbe: frei, start: L.heute() };
    f.neuesFoto = null;
    e.innerHTML = `<form novalidate><div class="blattkopf"><button type="button" class="neben" data-zu>Abbrechen</button><h2 id="blattTitel">${neu ? 'Neue Pflanze' : 'Bearbeiten'}</h2><button class="haupt" id="sichern">Sichern</button></div>
      <div class="blattinhalt"><div class="fotofeld"><img class="bild" id="vorschau" alt="" src="${h((f.foto && fotos[f.foto]) || PLATZHALTER)}">
        <label class="fotoknopf">Foto auswählen<input class="unsichtbar" id="foto" type="file" accept="image/*"></label><button type="button" class="weg" data-fotoweg ${f.foto ? '' : 'hidden'}>Foto entfernen</button></div>
      <div class="spalte"><div class="fehler" role="alert" id="ffehler" hidden></div>
        <label class="f">Name<input id="fname" maxlength="60" value="${h(f.name)}" placeholder="z. B. Monstera" autocomplete="off"></label>
        <label class="f">Standort<input id="fort" maxlength="60" value="${h(f.standort)}" placeholder="z. B. Wohnzimmer" list="orte" autocomplete="off"></label>
        <datalist id="orte">${[...new Set(d.pflanzen.map(x => x.standort).filter(Boolean))].map(o => `<option value="${h(o)}">`).join('')}</datalist>
        <label class="f">Beschreibung<textarea id="ftext" rows="3" maxlength="2000" placeholder="Licht, Pflege, Besonderheiten">${h(f.beschreibung)}</textarea></label>
        <fieldset><legend>Gießen alle</legend><div class="takt"><div class="zaehler"><button type="button" data-n="-1" aria-label="Weniger">−</button><output id="fn"></output><button type="button" data-n="1" aria-label="Mehr">+</button></div>
          <div class="reiter"><button type="button" data-einheit="tage">Tage</button><button type="button" data-einheit="wochen">Wochen</button></div></div></fieldset>
        ${l ? `<p class="matt">Zuletzt gegossen ${wann(l.datum)} von ${h(person(l.von))}.</p>` : `<label class="f">Zum ersten Mal gießen am<input id="fstart" type="date" value="${f.start}"></label>`}
        <fieldset><legend>Farbe im Kalender</legend><div class="farben">${['Grün', 'Violett', 'Ocker', 'Petrol', 'Terrakotta', 'Blau', 'Beere', 'Oliv'].map((n, i) => `<label style="--f:var(--p${i})"><input type="radio" name="farbe" value="${i}" aria-label="${n}" ${i === f.farbe ? 'checked' : ''}><span></span></label>`).join('')}</div></fieldset>
        ${neu ? '' : '<button type="button" class="loeschen" data-loeschen>Pflanze löschen</button>'}</div></div></form>`;
    takt();
    e.showModal();
    if (neu && matchMedia('(min-width: 721px)').matches) $('#fname').focus(); else e.querySelector('[data-zu]').focus();
  }
  function takt() {
    f.intervall = Math.max(1, Math.min(60, f.intervall));
    $('#fn').textContent = f.intervall;
    document.querySelectorAll('[data-einheit]').forEach(b => b.setAttribute('aria-pressed', b.dataset.einheit === f.einheit));
  }
  const fehler = t => { const e = $('#ffehler'); e.textContent = t; e.hidden = !t; if (t) e.scrollIntoView({ block: 'nearest' }); };

  // Verkleinert Fotos auf höchstens 1400 Pixel, damit der Speicher lange reicht.
  async function verkleinern(datei) {
    const u = URL.createObjectURL(datei), img = new Image();
    try {
      img.src = u;
      await img.decode();
    } catch { URL.revokeObjectURL(u); throw new Error('Dieses Bildformat kann der Browser nicht lesen. Bitte nimm ein JPEG oder PNG.'); }
    const m = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * m)); c.height = Math.max(1, Math.round(img.naturalHeight * m));
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(u);
    for (const q of [.82, .65, .45]) {
      const b = await new Promise(ja => c.toBlob(ja, 'image/jpeg', q));
      if (b && b.size < 1e6) return b;
    }
    throw new Error('Das Foto ist zu groß.');
  }

  async function sichern() {
    f.name = $('#fname').value.trim(); f.standort = $('#fort').value.trim(); f.beschreibung = $('#ftext').value.trim();
    f.farbe = +document.querySelector('[name=farbe]:checked').value;
    if ($('#fstart')) f.start = $('#fstart').value || L.heute();
    if (!f.name) { fehler('Bitte gib der Pflanze einen Namen.'); $('#fname').focus(); return; }
    const knopf = $('#sichern'), alt = d.pflanzen.find(p => p.id === f.id)?.foto, { neuesFoto, ...p } = f;
    fehler(''); knopf.disabled = true; knopf.textContent = 'Sichert …';
    let hoch = null;
    try {
      if (neuesFoto) p.foto = hoch = await S.fotoHoch(neuesFoto);
      await S.pflanzeSichern(p);
    } catch (e) {
      if (hoch) S.fotoLoeschen(hoch).catch(() => {});
      knopf.disabled = false; knopf.textContent = 'Sichern';
      return fehler(e.message);
    }
    if (alt && alt !== p.foto) S.fotoLoeschen(alt).catch(() => {});
    $('#blatt').close();
    neuLaden();
  }
  async function pflanzeLoeschen() {
    const p = d.pflanzen.find(x => x.id === f.id);
    if (!p || !await frage(`${p.name} löschen?`, 'Foto, Beschreibung und alle abgehakten Termine werden gelöscht. Das lässt sich nicht rückgängig machen.', 'Löschen')) return;
    $('#blatt').close();
    if (await sofort(() => { d.pflanzen = d.pflanzen.filter(x => x.id !== p.id); }, () => S.pflanzeLoeschen(p.id)) && p.foto) S.fotoLoeschen(p.foto).catch(() => {});
  }

  // ------------------------------------------------------------- Gießen

  async function giessen(id, am, warGegossen) {
    const p = d.pflanzen.find(x => x.id === id), jetzt = L.heute();
    if (!p) return;
    if (warGegossen) {
      const g = d.giessungen.find(x => x.pflanze_id === id && x.datum === am);
      if (!g) return;
      const eigen = g.von === d.ich && am === jetzt;
      if (!eigen && !await frage('Eintrag entfernen?', `${p.name} wurde ${wann(am)} von ${person(g.von)} gegossen. Der nächste Termin wird danach neu berechnet.`, 'Entfernen')) return;
      return sofort(() => { d.giessungen = d.giessungen.filter(x => x !== g); }, () => S.giessungLoeschen(id, am));
    }
    if (d.giessungen.some(x => x.pflanze_id === id && x.datum === jetzt)) return hinweis(`${p.name} wurde heute schon gegossen.`);
    const gut = sofort(() => d.giessungen.push({ id: 'neu', pflanze_id: id, datum: jetzt, von: d.ich, erstellt_am: new Date().toISOString() }), () => S.giessen(id, jetzt));
    hinweis(`${p.name} heute gegossen, wieder ${wann(L.plus(jetzt, L.tage(p)))}.`, 'Rückgängig', async () => {
      if (await gut) sofort(() => { d.giessungen = d.giessungen.filter(x => !(x.pflanze_id === id && x.datum === jetzt)); }, () => S.giessungLoeschen(id, jetzt));
    });
  }

  // ------------------------------------------------- Kleine Eingabefenster

  function eingabe(titel, name, wert, art, tun) {
    const e = $('#blatt');
    e.innerHTML = `<form><div class="blattkopf"><button type="button" class="neben" data-zu>Abbrechen</button><h2 id="blattTitel">${titel}</h2><button class="haupt" id="sichern">Sichern</button></div>
      <div class="spalte" style="padding:22px"><div class="fehler" role="alert" id="ffehler" hidden></div><label class="f">${name}<input id="wert" type="${art}" value="${h(wert)}" required maxlength="${art === 'password' ? 72 : 40}" ${art === 'password' ? 'minlength="8" autocomplete="new-password"' : ''}></label></div></form>`;
    f = null;
    e.eingabe = async () => {
      const w = art === 'password' ? $('#wert').value : $('#wert').value.trim();
      if (!w) return fehler('Bitte fülle das Feld aus.');
      $('#sichern').disabled = true;
      try { await tun(w); e.close(); neuLaden(); } catch (x) { fehler(x.message); $('#sichern').disabled = false; }
    };
    e.showModal(); $('#wert').focus();
  }

  // ---------------------------------------------------------- Anmeldung

  async function tuer(modus) {
    const code = new URLSearchParams(location.hash.slice(1)).get('einladung') || '';
    let info = {}, problem = '';
    try { info = await S.info(code); } catch (e) { problem = e.message; }
    const darf = info.offen || info.haushalt;
    if (code && !darf && !problem) problem = 'Dieser Einladungslink ist abgelaufen oder wurde schon benutzt. Bitte um einen neuen Link.';
    const neu = darf && modus !== 'anmelden';
    $('#laden').hidden = true; $('#app').hidden = true;
    const e = $('#tuer'); e.hidden = false;
    e.innerHTML = `<form class="tuer"><img src="bilder/icon.svg" alt=""><h1>${neu ? (info.haushalt ? 'Willkommen!' : 'Haushalt anlegen') : 'Anmelden'}</h1>
      <p>${neu ? (info.haushalt ? `Du bist zu „${h(info.haushalt)}“ eingeladen. Lege dafür ein Konto an.` : 'Du legst das erste Konto an. Alle weiteren brauchen eine Einladung von dir.') : 'Neue Konten gibt es nur mit einem Einladungslink.'}</p>
      <div class="fehler" role="alert" ${problem ? '' : 'hidden'}>${h(problem)}</div>
      ${neu ? '<label class="f">Dein Name<input name="name" required maxlength="40" autocomplete="given-name"></label>' : ''}
      ${neu && !info.haushalt ? '<label class="f">Name des Haushalts<input name="haushalt" required maxlength="60" value="Unser Zuhause"></label>' : ''}
      <label class="f">E-Mail<input name="email" type="email" required autocomplete="email"></label>
      <label class="f">Passwort${neu ? ' (mindestens 8 Zeichen)' : ''}<input name="passwort" type="password" required maxlength="72" ${neu ? 'minlength="8" autocomplete="new-password"' : 'autocomplete="current-password"'}></label>
      <button class="haupt">${neu ? 'Konto anlegen' : 'Anmelden'}</button>
      ${darf ? `<button type="button" class="wechsel">${neu ? 'Ich habe schon ein Konto' : 'Konto anlegen'}</button>` : ''}</form>`;
    const w = e.querySelector('.wechsel');
    if (w) w.onclick = () => tuer(neu ? 'anmelden' : '');
    e.querySelector('form').onsubmit = async ev => {
      ev.preventDefault();
      const x = new FormData(ev.target), k = e.querySelector('.haupt'), m = e.querySelector('.fehler');
      k.disabled = true; m.hidden = true;
      try {
        if (neu) await S.registrieren(x.get('email').trim(), x.get('passwort'), { name: x.get('name').trim(), haushalt: (x.get('haushalt') || '').trim(), einladung: code });
        else await S.anmelden(x.get('email').trim(), x.get('passwort'));
        if (code) history.replaceState(null, '', location.pathname + location.search);
        await laden();
        S.beobachten(spaeterLaden);
      } catch (y) { m.textContent = y.message; m.hidden = false; k.disabled = false; }
    };
  }

  // ------------------------------------------------------------- Klicks

  document.addEventListener('click', async ev => {
    const b = ev.target.closest('button, [data-tag]');
    if (!b) return;
    const x = b.dataset;
    if ('giessen' in x) return giessen(x.giessen, x.am, b.getAttribute('aria-pressed') === 'true');
    const tag = b.closest('[data-tag]');
    if (tag) { z.wahl = tag.dataset.tag; return zeigen(); }
    if (x.ansicht) { z.ansicht = x.ansicht; zeigen(); return scrollTo(0, 0); }
    if (x.blaettern) {
      if (z.modus === 'woche') { z.wahl = L.plus(z.wahl, 7 * x.blaettern); z.monat = z.wahl.slice(0, 7); }
      else z.monat = L.plus(z.monat + '-01', x.blaettern > 0 ? 31 : -1).slice(0, 7);
      return zeigen();
    }
    if ('heute' in x) { z.wahl = L.heute(); z.monat = z.wahl.slice(0, 7); return zeigen(); }
    if (x.modus) {
      if (x.modus === 'woche' && z.wahl.slice(0, 7) !== z.monat) z.wahl = z.monat + '-01';
      if (x.modus === 'monat') z.monat = z.wahl.slice(0, 7);
      z.modus = x.modus; return zeigen();
    }
    if ('neu' in x) return formular();
    if (x.bearbeiten) return formular(d.pflanzen.find(p => p.id === x.bearbeiten));
    if ('zu' in x) return $('#blatt').close();
    if (x.n) { f.intervall += +x.n; return takt(); }
    if (x.einheit) { f.einheit = x.einheit; return takt(); }
    if ('fotoweg' in x) { f.neuesFoto = f.foto = null; $('#vorschau').src = PLATZHALTER; b.hidden = true; return; }
    if ('loeschen' in x) return pflanzeLoeschen();
    if ('thema' in x) {
      if (x.thema) document.documentElement.dataset.theme = x.thema; else delete document.documentElement.dataset.theme;
      try { x.thema ? localStorage.setItem('darstellung', x.thema) : localStorage.removeItem('darstellung'); } catch {}
      return zeigen();
    }
    if (x.umbenennen === 'haushalt') return eingabe('Haushalt umbenennen', 'Name', d.haushalt.name, 'text', w => S.haushaltName(w));
    if (x.umbenennen === 'ich') return eingabe('Name ändern', 'Dein Name', d.mitglieder.find(m => m.user_id === d.ich).name, 'text', w => S.meinName(w));
    if ('passwort' in x) return eingabe('Passwort ändern', 'Neues Passwort (mindestens 8 Zeichen)', '', 'password', async w => { await S.passwort(w); hinweis('Passwort geändert.'); });
    if ('beispiele' in x) { await S.beispiele(); return neuLaden(); }
    if ('leeren' in x) { if (await frage('Testdaten löschen?', 'Alle Pflanzen und Fotos in diesem Browser werden gelöscht.', 'Löschen')) { await S.allesLoeschen(); neuLaden(); } return; }
    if ('abmelden' in x) { await S.abmelden(); einladung = ''; d = null; return tuer(); }
    if ('einladen' in x) {
      b.disabled = true;
      try { einladung = location.href.split('#')[0] + '#einladung=' + await S.einladen(); zeigen(); } catch (e) { hinweis(e.message); b.disabled = false; }
      return;
    }
    if ('kopieren' in x) {
      try { await navigator.clipboard.writeText(einladung); hinweis('Link kopiert.'); } catch { const i = $('.linkfeld'); i.focus(); i.select(); hinweis('Der Link ist markiert und kann kopiert werden.'); }
    }
  });
  $('#blatt').addEventListener('submit', ev => { ev.preventDefault(); f ? sichern() : ev.currentTarget.eingabe(); });
  $('#blatt').addEventListener('change', async ev => {
    if (ev.target.id !== 'foto' || !ev.target.files[0]) return;
    const fuer = f;
    try {
      const b = await verkleinern(ev.target.files[0]);
      if (f !== fuer) return;
      f.neuesFoto = b; fehler('');
      $('#vorschau').src = URL.createObjectURL(b); $('[data-fotoweg]').hidden = false;
    } catch (e) { fehler(e.message); }
    ev.target.value = '';
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && d) neuLaden(); });

  // -------------------------------------------------------------- Start

  (async () => {
    try {
      if (await S.start()) { await laden(); if (d) S.beobachten(spaeterLaden); } else await tuer();
    } catch (e) {
      $('#laden').innerHTML = `<div class="leer"><p>${h(e.message)}</p><button class="haupt" onclick="location.reload()">Erneut versuchen</button></div>`;
    }
  })();
})();
