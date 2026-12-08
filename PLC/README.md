# PLC LAB — curs interactiv de automate programabile (v2)

Șapte module HTML interactive, în limba română, cu un simulator PLC în stilul unui mediu de programare industrial.

Deschide `index.html` în browser. Totul rulează local, fără internet și fără instalare.

## Structură
- `index.html` — cuprinsul cursului, cu progresul pe fiecare modul
- `Modul_01.html` … `Modul_07.html` — modulele
- `assets/plclab.css`, `assets/plclab.js` — design comun (temă luminoasă / întunecată), navigație, progres, teste
- `assets/plcsim.css`, `assets/plcsim.js` — simulatorul PLC: editor LAD/FBD, monitorizare online,
  ciclu de scan (PII → OB1 → PIQ), CPU cu LED-uri, panou de intrări, tabel de urmărire, diagramă de timp
- `assets/schema.js` — primitive pentru schemele electrice

Progresul și tema aleasă se salvează local, în browser (`localStorage`).
Simulările au scop exclusiv didactic.
