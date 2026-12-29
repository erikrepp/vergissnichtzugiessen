# VergissNichtZuGießen

Gießkalender für einen gemeinsamen Haushalt.

## 1. Sofort ausprobieren (Testmodus)

ZIP entpacken und `index.html` doppelklicken. Du musst nichts installieren.
Im Testmodus bleibt alles nur in diesem Browser gespeichert. Mit „Beispiele laden“ bekommst du sechs Pflanzen zum Durchklicken.

## 2. Supabase einrichten

1. Auf https://supabase.com ein Konto und ein neues Projekt anlegen, am besten in einer EU-Region.
   Das Datenbank-Passwort brauchst du für die App nicht, bewahre es aber auf.
2. Links **SQL Editor** öffnen, den ganzen Inhalt von `supabase/setup.sql` einfügen und auf **Run** klicken.
   Falls Supabase vor dem Ausführen nachfragt, bestätigen. Das Skript nur einmal ausführen.

## 3. E-Mail-Bestätigung ausschalten

**Authentication → Sign In / Providers → Email → „Confirm email“ aus**, dann speichern.

Der eingebaute Mailversand von Supabase schreibt nur an Mitglieder deines Supabase-Projekts. Dein Partner bekäme also nie eine Bestätigung.
Vor Fremden schützt stattdessen der Einladungslink.

## 4. App verbinden

In den Projekteinstellungen (**Settings → API Keys**) den **Publishable key** kopieren.
Die **Project URL** steht unter **Settings → Data API** oder oben unter **Connect**. Beides in `config.js` eintragen:

```js
window.KONFIG = {
  supabaseUrl: 'https://deinprojekt.supabase.co',
  supabaseKey: 'sb_publishable_...'
};
```

`index.html` neu laden. Pflanzen aus dem Testmodus werden nicht übernommen.

**Lege dein eigenes Konto direkt danach an.** Das erste Konto gründet den Haushalt, danach ist die Registrierung geschlossen.

## 5. Einladung lokal testen

1. Unter **Haushalt** einen Einladungslink erstellen und kopieren.
2. Den Link in einem privaten Fenster öffnen und ein zweites Konto anlegen.
3. In einem Fenster abhaken: Im anderen sollte es kurz darauf erscheinen.

Das Testkonto kannst du unter **Authentication → Users** wieder löschen.

## Wie der Speicher geschützt ist

- Neue Konten entstehen nur mit einem Einladungslink. Er gilt sieben Tage und genau einmal. Das prüft die Datenbank, nicht nur die Website.
- Ohne Anmeldung lässt sich nichts lesen, eintragen oder hochladen.
- Jedes Konto sieht nur den eigenen Haushalt.
- Fotos werden vor dem Hochladen verkleinert. Der Speicher nimmt nur JPEG bis 1 MB an.
- Der Publishable key darf öffentlich sein. **Der Secret key (`sb_secret_...`) gehört nie in diese Dateien oder auf GitHub.**

## Später: auf GitHub Pages veröffentlichen

1. Ein öffentliches Repository anlegen, z. B. `vergissnichtzugiessen` (ohne ß), und den Inhalt dieses Ordners hochladen.
2. **Settings → Pages → Deploy from a branch → main, / (root)**.
3. Erst dann den Einladungslink für deinen Partner auf der veröffentlichten Seite erstellen.

## Gut zu wissen

- **Pause:** Im Gratis-Tarif pausiert Supabase ein Projekt nach einer Woche ohne Nutzung. Im Dashboard lässt es sich wieder starten.
- **Passwort vergessen:** Im SQL Editor ein neues setzen und danach in der App ändern:

  ```sql
  update auth.users
  set encrypted_password = extensions.crypt('NeuesPasswort', extensions.gen_salt('bf'))
  where email = 'name@example.com';
  ```

- **Neuer Termin:** Er zählt immer ab dem Tag, an dem du abhakst.

## Dateien

| Datei | Zweck |
| --- | --- |
| `index.html`, `style.css` | Aufbau und Aussehen, Farben stehen oben in `style.css` |
| `config.js` | Verbindung zu Supabase |
| `js/logik.js` | Berechnung der Gießtermine |
| `js/speicher.js` | Speichern im Browser oder in Supabase |
| `js/app.js` | Anzeige und Bedienung |
| `supabase/setup.sql` | Datenbank und Zugriffsregeln |
| `vendor/supabase.js` | Supabase-Bibliothek, Version 2.121.0 |
