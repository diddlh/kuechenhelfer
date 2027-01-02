// Firebase-Konfiguration (Firebase-Konsole > Projekteinstellungen > Allgemein > Meine Apps).
// Diese Werte sind nicht geheim: Den Zugriff schützen die Anmeldung und firestore.rules.
// Solange hier null steht, läuft die App als Vorschau und speichert nur auf diesem Gerät.
export const firebaseConfig = {
  apiKey: 'AIzaSyAHFbwXyjLcX1oAdMZUOywSKlt6QYj66lY',
  authDomain: 'kuechenhelfer-13fcf.firebaseapp.com',
  projectId: 'kuechenhelfer-13fcf',
  storageBucket: 'kuechenhelfer-13fcf.firebasestorage.app',
  messagingSenderId: '283179745632',
  appId: '1:283179745632:web:ac4f0c6d4f0f0b45e51e05',
};
// Für Erinnerungen: Projekteinstellungen > Cloud Messaging > Web-Push-Zertifikate > Schlüsselpaar (öffentlicher Schlüssel).
export const pushKey = 'BGY8kGp6m-dhNx_nLsP_4TtEkWpEsizhD4wYGKB-GOGcTqd5twBfMGM0zXPo73jqLPzKAy5dxMZSCGykJaq3-mg';
// Testphase: auffälliger, schwebender Feedback-Knopf. Auf false gestellt, kommen die kleinen Knöpfe oben zurück.
export const testphase = true;
// Erst auf true stellen, wenn der Zeitplan in helfer/Code.gs läuft (Funktion einrichten).
export const erinnerungen = false;
// Liest Rezepte aus Links: Adresse der Web-App aus helfer/Code.gs, beginnt mit https://script.google.com/macros/s/
export const helferUrl = 'https://script.google.com/macros/s/AKfycbyDPxCa101NSQvPiLKdGWg0yyPXn5rB0CpfSMbhNKgx2aKJv0RMsqUb0RZv8Y-prlUVNg/exec';
