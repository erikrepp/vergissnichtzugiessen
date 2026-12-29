// Reine Rechenlogik: Datumsangaben sind Texte im Format JJJJ-MM-TT.
const Logik = (() => {
  const zuDatum = t => new Date(t + 'T00:00:00Z');
  const zuText = d => d.toISOString().slice(0, 10);

  function heute() {
    const d = new Date();
    return zuText(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));
  }
  function plus(t, tage) {
    const d = zuDatum(t);
    d.setUTCDate(d.getUTCDate() + tage);
    return zuText(d);
  }
  const abstand = (von, bis) => Math.round((zuDatum(bis) - zuDatum(von)) / 864e5);
  const wochentag = t => (zuDatum(t).getUTCDay() + 6) % 7; // Montag = 0
  const montag = t => plus(t, -wochentag(t));
  const format = (t, o) => zuDatum(t).toLocaleDateString('de-DE', { timeZone: 'UTC', ...o });

  const tage = p => p.einheit === 'wochen' ? p.intervall * 7 : p.intervall;

  function intervallText(p) {
    if (p.einheit === 'wochen') return p.intervall === 1 ? 'Jede Woche' : `Alle ${p.intervall} Wochen`;
    return p.intervall === 1 ? 'Jeden Tag' : `Alle ${p.intervall} Tage`;
  }

  // Letztes Gießen je Pflanze: { pflanzeId: giessung }
  function letzte(giessungen) {
    const m = {};
    for (const g of giessungen) if (!m[g.pflanze_id] || g.datum > m[g.pflanze_id].datum) m[g.pflanze_id] = g;
    return m;
  }

  // Nächster Termin: letztes Abhaken + Intervall, sonst der gewählte Starttag.
  const faellig = (p, l) => l ? plus(l.datum, tage(p)) : p.start;

  // Alle Einträge zwischen zwei Tagen: { tag: [{ art, pflanze, giessung? }] }
  // art: 'gegossen' | 'ueberfaellig' | 'faellig' | 'geplant'
  function kalender(pflanzen, giessungen, von, bis, jetzt) {
    const l = letzte(giessungen), nachId = Object.fromEntries(pflanzen.map(p => [p.id, p])), k = {};
    const dazu = (tag, e) => { if (tag >= von && tag <= bis) (k[tag] ||= []).push(e); };
    for (const g of giessungen) if (nachId[g.pflanze_id]) dazu(g.datum, { art: 'gegossen', pflanze: nachId[g.pflanze_id], giessung: g });
    for (const p of pflanzen) {
      const n = faellig(p, l[p.id]);
      dazu(n, { art: n < jetzt ? 'ueberfaellig' : n === jetzt ? 'faellig' : 'geplant', pflanze: p, seit: n });
      // Folgetermine zählen ab dem nächsten möglichen Gießen, frühestens ab heute.
      const schritt = tage(p);
      let t = plus(n < jetzt ? jetzt : n, schritt);
      if (t < von) t = plus(t, Math.ceil(abstand(t, von) / schritt) * schritt);
      for (; t <= bis; t = plus(t, schritt)) dazu(t, { art: 'geplant', pflanze: p });
    }
    for (const tag in k) k[tag].sort((a, b) => a.pflanze.name.localeCompare(b.pflanze.name, 'de'));
    return k;
  }

  return { heute, plus, abstand, montag, format, tage, intervallText, letzte, faellig, kalender };
})();
if (typeof module !== 'undefined') module.exports = Logik;
