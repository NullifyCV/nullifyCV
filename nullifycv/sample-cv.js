(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const dialog = byId('sample-cv');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const open = byId('sample-open'), toggle = byId('sample-toggle');
  const options = byId('sample-options'), note = byId('sample-note');
  const fields = dialog.querySelector('.sc-fields');
  // Use only known translations. Keep the rest of the tool in English.
  const translations = {
    "nl": {
      "open": "Probeer een voorbeeld-cv",
      "noFile": "Geen bestand nodig",
      "badge": "Interactieve demo · Fictief cv",
      "title": "Wat wil je delen?",
      "close": "Demo sluiten",
      "role": "Operationeel coördinator",
      "experience": "Plande diensten en beheerde de voorraad op drie locaties. Verminderde het aantal vertraagde orders met 18%.",
      "skills": "Personeelsplanning · Excel · Logistiek",
      "choose": "Welke gegevens wil je verbergen?",
      "name": "Naam",
      "email": "E-mailadres",
      "phone": "Telefoonnummer",
      "hidden": "Verborgen",
      "before": "Voor · 3 gegevens gevonden. Geselecteerd: #.",
      "after": "Na · # van 3 verborgen. Controleer wat zichtbaar blijft.",
      "original": "Toon origineel",
      "redact": "Verberg geselecteerde gegevens",
      "own": "Mijn eigen cv gebruiken →",
      "foot": "Alleen een tekstvoorbeeld. Controleer het bestand voordat je het deelt.",
      "error": "De scanner is niet beschikbaar. Laad de pagina opnieuw."
    },
    "de": {
      "open": "Beispiel-Lebenslauf testen",
      "noFile": "Keine Datei erforderlich",
      "badge": "Interaktive Demo · Fiktiver Lebenslauf",
      "title": "Was möchten Sie teilen?",
      "close": "Demo schließen",
      "role": "Koordination des Betriebs",
      "experience": "Schichtplanung und Bestandsverwaltung an drei Standorten. Zahl der verspäteten Aufträge um 18 % gesenkt.",
      "skills": "Personalplanung · Excel · Logistik",
      "choose": "Welche Angaben möchten Sie ausblenden?",
      "name": "Name",
      "email": "E-Mail",
      "phone": "Telefon",
      "hidden": "Ausgeblendet",
      "before": "Vorher · 3 Angaben erkannt. Ausgewählt: #.",
      "after": "Nachher · # von 3 ausgeblendet. Prüfen Sie die sichtbaren Angaben.",
      "original": "Original anzeigen",
      "redact": "Auswahl ausblenden",
      "own": "Eigenen Lebenslauf verwenden →",
      "foot": "Nur Textvorschau. Prüfen Sie die Datei vor der Weitergabe.",
      "error": "Scanner nicht verfügbar. Laden Sie die Seite neu."
    },
    "fr": {
      "open": "Essayer avec un CV fictif",
      "noFile": "Aucun fichier requis",
      "badge": "Démo interactive · CV fictif",
      "title": "Que souhaitez-vous partager ?",
      "close": "Fermer la démo",
      "role": "Responsable des opérations",
      "experience": "Gestion des plannings et des stocks de trois sites. Réduction de 18 % du nombre de commandes en retard.",
      "skills": "Planification des équipes · Excel · Logistique",
      "choose": "Quelles informations masquer ?",
      "name": "Nom",
      "email": "E-mail",
      "phone": "Téléphone",
      "hidden": "Masqué",
      "before": "Avant · 3 éléments détectés. Sélection : #.",
      "after": "Après · # sur 3 masqués. Vérifiez ce qui reste visible.",
      "original": "Voir l’original",
      "redact": "Masquer la sélection",
      "own": "Utiliser mon CV →",
      "foot": "Aperçu du texte uniquement. Vérifiez le fichier avant de le partager.",
      "error": "Analyse indisponible. Rechargez la page."
    },
    "es": {
      "open": "Probar con un CV de ejemplo",
      "noFile": "Sin archivo propio",
      "badge": "Demo interactiva · CV ficticio",
      "title": "¿Qué quieres compartir?",
      "close": "Cerrar la demo",
      "role": "Coordinación de operaciones",
      "experience": "Gestioné los turnos y el inventario de tres centros. Reduje un 18 % los pedidos con retraso.",
      "skills": "Planificación de turnos · Excel · Logística",
      "choose": "¿Qué datos quieres ocultar?",
      "name": "Nombre",
      "email": "Correo electrónico",
      "phone": "Teléfono",
      "hidden": "Oculto",
      "before": "Antes · 3 datos detectados. Seleccionados: #.",
      "after": "Después · # de 3 ocultos. Revisa los datos visibles.",
      "original": "Ver original",
      "redact": "Ocultar selección",
      "own": "Usar mi propio CV →",
      "foot": "Solo se muestra el texto. Revisa el archivo antes de compartirlo.",
      "error": "El análisis no está disponible. Vuelve a cargar la página."
    },
    "fi": {
      "open": "Kokeile esimerkki-CV:llä",
      "noFile": "Et tarvitse tiedostoa",
      "badge": "Interaktiivinen demo · Kuvitteellinen CV",
      "title": "Mitä haluat jakaa?",
      "close": "Sulje demo",
      "role": "Toimintakoordinaattori",
      "experience": "Vastasin kolmen toimipisteen työvuoroista ja varastosta. Vähensin myöhästyneiden tilausten määrää 18 %.",
      "skills": "Työvuorosuunnittelu · Excel · Logistiikka",
      "choose": "Valitse piilotettavat tiedot",
      "name": "Nimi",
      "email": "Sähköposti",
      "phone": "Puhelin",
      "hidden": "Piilotettu",
      "before": "Ennen · 3 tietoa tunnistettu. Valittu: #.",
      "after": "Jälkeen · Piilotettu #/3. Tarkista näkyviin jääneet tiedot.",
      "original": "Näytä alkuperäinen",
      "redact": "Piilota valitut tiedot",
      "own": "Käytä omaa CV:tä →",
      "foot": "Vain tekstin esikatselu. Tarkista tiedosto ennen jakamista.",
      "error": "Tunnistus ei ole käytettävissä. Lataa sivu uudelleen."
    },
    "sv": {
      "open": "Prova med ett exempel-CV",
      "noFile": "Ingen egen fil behövs",
      "badge": "Interaktiv demo · Fiktivt CV",
      "title": "Vad vill du dela?",
      "close": "Stäng demon",
      "role": "Driftkoordinator",
      "experience": "Samordnade scheman och lager på tre platser. Minskade antalet försenade beställningar med 18 %.",
      "skills": "Personalplanering · Excel · Logistik",
      "choose": "Vilka uppgifter vill du dölja?",
      "name": "Namn",
      "email": "E-post",
      "phone": "Telefon",
      "hidden": "Dolt",
      "before": "Före · 3 uppgifter hittades. Valda: #.",
      "after": "Efter · # av 3 dolda. Kontrollera vad som syns.",
      "original": "Visa originalet",
      "redact": "Dölj valda uppgifter",
      "own": "Använd mitt eget CV →",
      "foot": "Endast textförhandsvisning. Kontrollera filen innan du delar den.",
      "error": "Skannern är inte tillgänglig. Ladda om sidan."
    },
    "ko": {
      "open": "예시 이력서로 체험하기",
      "noFile": "파일 없이 체험 가능",
      "badge": "체험 데모 · 가상 이력서",
      "title": "어떤 정보를 공유하시겠어요?",
      "close": "데모 닫기",
      "role": "운영 코디네이터",
      "experience": "세 지점의 근무 일정과 재고를 관리하고 주문 지연 건수를 18% 줄였습니다.",
      "skills": "인력 계획 · Excel · 물류",
      "choose": "숨길 정보를 선택하세요",
      "name": "이름",
      "email": "이메일",
      "phone": "전화번호",
      "hidden": "숨김",
      "before": "변경 전 · 3개 감지, #개 선택",
      "after": "변경 후 · 3개 중 #개 숨김. 남은 정보를 확인하세요.",
      "original": "원본 보기",
      "redact": "선택한 정보 숨기기",
      "own": "내 이력서 사용하기 →",
      "foot": "텍스트 미리보기입니다. 공유하기 전에 파일을 확인하세요.",
      "error": "현재 정보를 감지할 수 없습니다. 페이지를 새로고침하세요."
    }
  };
  const locale = (location.search || '').match(/[?&]demoLang=([a-zA-Z-]+)(?:&|$)/)?.[1];
  const t = Object.prototype.hasOwnProperty.call(translations, locale) ? translations[locale] : null;
  if (t || locale === 'en-CA' || locale === 'en-GB') {
    dialog.lang = open.lang = locale;
    if (t) {
      dialog.querySelector('.sc-top small').textContent = t.badge;
      byId('sample-title').textContent = t.title;
      byId('sample-close').setAttribute('aria-label', t.close);
      dialog.querySelector('.sc-paper h3').textContent = t.role;
      dialog.querySelector('.sc-paper p').textContent = t.experience;
      dialog.querySelector('.sc-skills').textContent = t.skills;
      options.querySelector('legend').textContent = t.choose;
      dialog.querySelector('.sc-foot').textContent = t.foot;
    }
    const hint = open.querySelector('small');
    hint.textContent = t?.noFile || 'No file needed';
    open.replaceChildren(open.querySelector('span'), t?.open ||
      (locale === 'en-CA' ? 'Try a sample resume' : 'Try a sample CV'), hint);
    byId('sample-own').textContent = t?.own ||
      (locale === 'en-CA' ? 'Use my own resume →' : 'Use my own CV →');
  }
  const sample = [
    ['NAME', t?.name || 'Name', 'Jordan Rivera'],
    ['EMAIL', t?.email || 'Email', 'jordan.rivera@example.com'],
    ['PHONE', t?.phone || 'Phone', '+1 202 555 0148']
  ];
  const text = sample.map(row => row[2]).concat(
    Array.from(dialog.querySelectorAll('.sc-paper > :not(.sc-fields)'), el => el.textContent)
  ).join('\n');
  let after = false, completed = false, pending = false;
  function track(name) {
    try { if (typeof window.va === 'function') window.va('event', { name }); } catch {}
  }
  const controls = sample.map(([type, label, value]) => {
    const line = document.createElement('span');
    const box = document.createElement('input');
    const choice = document.createElement('label');
    box.type = 'checkbox';
    choice.append(box, label);
    fields.append(line);
    options.append(choice);
    box.onchange = () => { after = false; render(); };
    return { type, label, value, line, box };
  });
  function render() {
    let count = 0;
    for (const { line, value, box, label } of controls) {
      if (box.checked) count++;
      line.className = box.checked ? (after ? 'sc-hidden' : 'sc-mark') : '';
      line.textContent = after && box.checked ? (t ? label + ' · ' + t.hidden : label + ' hidden') : value;
    }
    note.textContent = t ? (after ? t.after : t.before).replace('#', String(count)) : after
      ? 'After · ' + count + ' of 3 hidden. Check what remains visible.'
      : 'Before · 3 details detected. ' + count + ' selected.';
    toggle.disabled = count === 0;
    toggle.textContent = after ? (t?.original || 'Show original') : (t?.redact || 'Redact selected details');
  }
  function start() {
    if (dialog.open) return;
    completed = after = false;
    dialog.showModal();
    dialog.scrollTop = 0;
    try {
      const hits = scanForPII(text, { name: true, contact: true });
      for (const c of controls) {
        c.box.checked = hits.some(h => h.type === c.type && h.value === c.value);
        if (!c.box.checked) throw new Error('Sample mismatch');
      }
      options.disabled = false;
      render();
      track('demo_started');
    } catch {
      for (const c of controls) c.box.checked = false;
      render();
      options.disabled = true;
      note.textContent = t?.error || 'The sample scanner is unavailable. Reload the page to try again.';
    }
  }
  toggle.onclick = () => {
    after = !after;
    render();
    if (after && !completed) {
      completed = true;
      pending = true;
      track('demo_completed');
    }
  };
  byId('sample-close').onclick = () => dialog.close();
  byId('sample-own').onclick = () => {
    dialog.close();
    const target = byId('drop').getClientRects().length ? byId('drop') : byId('frow');
    target.scrollIntoView({block:'center'});
    (target.querySelector('button') || target).focus({preventScroll:true});
  };
  // Only count an accepted single-file selection after a completed demo on this page.
  function accepted() {
    if (pending && byId('frow').classList.contains('show')) {
      pending = false;
      track('demo_to_real_upload');
    }
  }
  function observe(file) {
    if (!pending || !file || !/\.(pdf|docx?)$/i.test(file.name)) return;
    if (typeof currentFile !== 'undefined' && currentFile === file) accepted();
  }
  byId('fi').addEventListener('change', e => observe(e.target.files[0]));
  byId('drop').addEventListener('drop', e => observe(e.dataTransfer.files[0]));
  open.onclick = start;
  open.hidden = false;
  if (location.hash === '#sample-cv') {
    history.replaceState(history.state, '', location.pathname + location.search);
    start();
  }
})();
