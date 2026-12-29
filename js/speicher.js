// Zwei Speicher mit denselben Funktionen: Testmodus (nur dieser Browser) und Supabase.

const neueId = () => crypto.randomUUID ? crypto.randomUUID()
  : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));

// ---------------------------------------------------------------- Testmodus

function TestSpeicher() {
  let db = null, daten = null;
  const urls = {};
  const leer = () => ({
    haushalt: { name: 'Unser Zuhause' },
    mitglieder: [{ user_id: 'ich', name: 'Du' }],
    pflanzen: [], giessungen: [], fotos: {}
  });

  const oeffnen = () => new Promise((ja, nein) => {
    const r = indexedDB.open('vergissnichtzugiessen', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ja(r.result);
    r.onerror = () => nein(r.error);
  });
  const anfrage = (modus, f) => new Promise((ja, nein) => {
    const t = db.transaction('kv', modus), r = f(t.objectStore('kv'));
    t.oncomplete = () => ja(r.result);
    t.onerror = t.onabort = () => nein(new Error('Im Browser ist kein Speicherplatz mehr frei.'));
  });
  const sichern = () => db ? anfrage('readwrite', s => s.put(daten, 'daten')) : null;

  return {
    test: true,
    async start() {
      try { db = await oeffnen(); daten = await anfrage('readonly', s => s.get('daten')); } catch { db = null; }
      daten ||= leer();
      return true;
    },
    async laden() {
      return structuredClone({ ich: 'ich', haushalt: daten.haushalt, mitglieder: daten.mitglieder, pflanzen: daten.pflanzen, giessungen: daten.giessungen });
    },
    async pflanzeSichern(p) {
      const alt = daten.pflanzen.find(x => x.id === p.id);
      if (alt) Object.assign(alt, p); else daten.pflanzen.push({ ...p, id: neueId() });
      await sichern();
    },
    async pflanzeLoeschen(id) {
      daten.pflanzen = daten.pflanzen.filter(p => p.id !== id);
      daten.giessungen = daten.giessungen.filter(g => g.pflanze_id !== id);
      await sichern();
    },
    async giessen(pflanze_id, datum) {
      if (!daten.giessungen.some(g => g.pflanze_id === pflanze_id && g.datum === datum))
        daten.giessungen.push({ id: neueId(), pflanze_id, datum, von: 'ich', erstellt_am: new Date().toISOString() });
      await sichern();
    },
    async giessungLoeschen(pflanze_id, datum) {
      daten.giessungen = daten.giessungen.filter(g => !(g.pflanze_id === pflanze_id && g.datum === datum));
      await sichern();
    },
    async fotoHoch(blob) { const id = neueId(); daten.fotos[id] = blob; await sichern(); return id; },
    async fotoLoeschen(id) { if (daten.fotos[id]) { delete daten.fotos[id]; await sichern(); } },
    async fotoUrls(pfade) {
      const o = {};
      for (const p of pfade) o[p] = p.startsWith('bilder/') ? p : daten.fotos[p] && (urls[p] ||= URL.createObjectURL(daten.fotos[p]));
      return o;
    },
    async haushaltName(name) { daten.haushalt.name = name; await sichern(); },
    async meinName(name) { daten.mitglieder[0].name = name; await sichern(); },
    beobachten() {},
    async beispiele() {
      const h = Logik.heute();
      if (!daten.mitglieder[1]) daten.mitglieder.push({ user_id: 'partner', name: 'Partner' });
      [['Monstera', 'Wohnzimmer', 1, 'wochen', 'monstera', 0, 7, 'Hell, aber keine direkte Sonne.'],
       ['Einblatt', 'Bad', 4, 'tage', 'einblatt', 1, 4, 'Lässt die Blätter hängen, wenn es Durst hat.'],
       ['Efeutute', 'Küche', 10, 'tage', 'efeutute', 2, 11, 'Steht oben auf dem Regal.'],
       ['Geigenfeige', 'Wohnzimmer', 10, 'tage', 'geigenfeige', 3, 8, 'Nicht umstellen.'],
       ['Bogenhanf', 'Schlafzimmer', 3, 'wochen', 'bogenhanf', 4, 15, 'Lieber zu wenig als zu viel gießen.'],
       ['Kaktus', 'Arbeitszimmer', 4, 'wochen', 'kaktus', 5, 13, 'Im Winter fast trocken halten.']
      ].forEach(([name, standort, intervall, einheit, bild, farbe, vor, beschreibung], i) => {
        const p = { id: neueId(), name, standort, beschreibung, foto: `bilder/${bild}.svg`, intervall, einheit, farbe, start: Logik.plus(h, -vor) };
        daten.pflanzen.push(p);
        for (let t = vor, n = i; t < 45; t += Logik.tage(p), n++)
          daten.giessungen.push({ id: neueId(), pflanze_id: p.id, datum: Logik.plus(h, -t), von: n % 2 ? 'partner' : 'ich', erstellt_am: Logik.plus(h, -t) + 'T12:00:00Z' });
      });
      await sichern();
    },
    async allesLoeschen() { daten = leer(); await sichern(); }
  };
}

// ----------------------------------------------------------------- Supabase

function SupabaseSpeicher(url, key) {
  const sb = supabase.createClient(url, key, { auth: { detectSessionInUrl: false } });
  const EIMER = 'pflanzenfotos', signiert = {};
  let haushaltId = null, kanal = null;

  function deutsch(e) {
    const t = `${e?.code || ''} ${e?.message || e}`;
    if (/invalid.*credentials/i.test(t)) return 'E-Mail oder Passwort stimmt nicht.';
    if (/already.*(registered|exists)/i.test(t)) return 'Zu dieser E-Mail gibt es schon ein Konto. Bitte melde dich an.';
    if (/database error|unexpected_failure/i.test(t)) return 'Das Konto konnte nicht angelegt werden. Der Einladungslink ist abgelaufen oder wurde schon benutzt.';
    if (/signup.*disabled/i.test(t)) return 'In Supabase sind neue Registrierungen ausgeschaltet.';
    if (/email_not_confirmed|not confirmed/i.test(t)) return 'Die E-Mail ist noch nicht bestätigt. Schalte in Supabase „Confirm email“ aus oder öffne den Link in der E-Mail.';
    if (/not authorized|rate limit|over_email/i.test(t)) return 'Supabase konnte keine Bestätigungs-E-Mail senden. Schalte „Confirm email“ aus (siehe LIESMICH, Schritt 3).';
    if (/weak_password|password.*(least|characters)/i.test(t)) return 'Das Passwort ist zu kurz oder zu einfach.';
    if (/email.*invalid|validate email/i.test(t)) return 'Diese E-Mail-Adresse ist ungültig.';
    if (/fetch|network|load failed/i.test(t)) return 'Supabase ist nicht erreichbar. Prüfe deine Verbindung. Wurde die App länger nicht genutzt, ist das Projekt vielleicht pausiert und lässt sich im Supabase-Dashboard wieder starten.';
    if (/PGRST202|PGRST205|42P01|schema cache/i.test(t)) return 'Die Datenbank ist noch nicht eingerichtet. Führe supabase/setup.sql im SQL Editor aus.';
    if (/invalid api key|401/i.test(t)) return 'Der Supabase-Schlüssel in config.js stimmt nicht.';
    return 'Das hat nicht geklappt: ' + (e?.message || t);
  }
  const ok = async anfrage => {
    let r;
    try { r = await anfrage; } catch (e) { throw new Error(deutsch(e)); }
    if (r.error) throw new Error(deutsch(r.error));
    return r.data;
  };
  const felder = p => Object.fromEntries(['name', 'standort', 'beschreibung', 'foto', 'intervall', 'einheit', 'farbe', 'start'].map(k => [k, p[k]]));

  return {
    test: false,
    async start() { return !!(await ok(sb.auth.getSession())).session; },
    info: code => ok(sb.rpc('einladung_info', { p_code: code || null })),
    anmelden: (email, password) => ok(sb.auth.signInWithPassword({ email, password })),
    async registrieren(email, password, angaben) {
      const d = await ok(sb.auth.signUp({ email, password, options: { data: angaben } }));
      if (!d.session) throw new Error('Das Konto ist angelegt, muss aber noch bestätigt werden. Schalte in Supabase „Confirm email“ aus oder öffne den Link in der E-Mail. Danach kannst du dich anmelden.');
    },
    async abmelden() {
      if (kanal) { sb.removeChannel(kanal); kanal = null; }
      await sb.auth.signOut({ scope: 'local' });
    },
    passwort: password => ok(sb.auth.updateUser({ password })),
    async laden() {
      const { session } = await ok(sb.auth.getSession());
      if (!session) return null;
      const alleGiessungen = async () => {
        const alle = [], ab = Logik.plus(Logik.heute(), -430);
        for (let i = 0; ; i += 1000) {
          const teil = await ok(sb.from('giessungen').select('id,pflanze_id,datum,von,erstellt_am').gte('datum', ab).order('datum').order('id').range(i, i + 999));
          alle.push(...teil);
          if (teil.length < 1000) return alle;
        }
      };
      const [haushalte, mitglieder, pflanzen, giessungen] = await Promise.all([
        ok(sb.from('haushalte').select('id,name')),
        ok(sb.from('mitglieder').select('user_id,name').order('erstellt_am')),
        ok(sb.from('pflanzen').select('*').order('erstellt_am')),
        alleGiessungen()
      ]);
      if (!haushalte[0]) throw new Error('Dein Konto gehört zu keinem Haushalt.');
      haushaltId = haushalte[0].id;
      return { ich: session.user.id, haushalt: haushalte[0], mitglieder, pflanzen, giessungen };
    },
    pflanzeSichern: p => p.id
      ? ok(sb.from('pflanzen').update(felder(p)).eq('id', p.id))
      : ok(sb.from('pflanzen').insert(felder(p))),
    pflanzeLoeschen: id => ok(sb.from('pflanzen').delete().eq('id', id)),
    giessen: (pflanze_id, datum) => ok(sb.from('giessungen').upsert({ pflanze_id, datum }, { onConflict: 'pflanze_id,datum', ignoreDuplicates: true })),
    giessungLoeschen: (pflanze_id, datum) => ok(sb.from('giessungen').delete().eq('pflanze_id', pflanze_id).eq('datum', datum)),
    async fotoHoch(blob) {
      const pfad = `${haushaltId}/${neueId()}.jpg`;
      await ok(sb.storage.from(EIMER).upload(pfad, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
      return pfad;
    },
    fotoLoeschen: pfad => ok(sb.storage.from(EIMER).remove([pfad])),
    async fotoUrls(pfade) {
      const jetzt = Date.now(), fehlt = pfade.filter(p => !signiert[p] || signiert[p].bis < jetzt);
      if (fehlt.length) for (const x of await ok(sb.storage.from(EIMER).createSignedUrls(fehlt, 86400)))
        if (x.signedUrl) signiert[x.path] = { url: x.signedUrl, bis: jetzt + 72e6 };
      return Object.fromEntries(pfade.map(p => [p, signiert[p]?.url]));
    },
    haushaltName: name => ok(sb.from('haushalte').update({ name }).eq('id', haushaltId)),
    async meinName(name) {
      const { session } = await ok(sb.auth.getSession());
      await ok(sb.from('mitglieder').update({ name }).eq('user_id', session.user.id));
    },
    async einladen() { return (await ok(sb.from('einladungen').insert({ haushalt_id: haushaltId }).select('code').single())).code; },
    beobachten(f) {
      if (kanal) return;
      kanal = sb.channel('haushalt');
      for (const table of ['pflanzen', 'giessungen', 'mitglieder', 'haushalte'])
        kanal.on('postgres_changes', { event: '*', schema: 'public', table }, f);
      kanal.subscribe();
    }
  };
}
