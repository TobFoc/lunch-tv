# Backoffice för personalen

Sidan `admin.html` låter personalen ändra **allergener**, **frukostmenyn** och **hockeykvällarna** samt ändra **lunchtider**, **brunch** och **stängda dagar** (röda dagar) och markera rätter som **slutsålda** direkt från en iPad eller telefon,
utan GitHub-konto. De skriver bara in en kod. Ändringen syns på TV:n inom ca 2 minuter.

Adress: `https://DITT-ANVÄNDARNAMN.github.io/lunch-tv/admin.html`
Lägg den som bokmärke eller som ikon på hemskärmen (Dela → Lägg till på hemskärmen).

## Hur det hänger ihop

```
Personalen  →  admin.html  →  Cloudflare-funktionen (kollar koden)  →  GitHub (sparar filen)  →  TV-sidan uppdateras
```

GitHub Pages kan bara visa sidor, inte ta emot ändringar. Därför finns en liten gratis funktion hos Cloudflare (`worker/worker.js`)
som kontrollerar koden och sparar ändringen i ert repo. GitHub-nyckeln ligger bara i Cloudflare, aldrig på sidan eller hos personalen.
Funktionen får bara ändra åtta filer (`allergener.json`, `frukost.json`, `brunch.json`, `lunch.json`, `hockey.json`, `oppettider.json`, `slutsald.json`, `ean.json`) och nekar ändringar som skulle göra TV:n trasig.

## Engångsinställning (ca 20 minuter, görs av en person)

### 1. Ladda upp de nya filerna till GitHub
Dra in `admin.html`, `BACKOFFICE.md`, `slutsald.json`, `brunch.json`, `lunch.json`, `oppettider.json`, `ean.json`, `kassa.html`, `kassa.webmanifest` och uppdaterade `index.html`, `README.md`, `hockey.json`, `frukost.json`.
Skapa mappen `worker` genom *Add file → Create new file*, skriv `worker/worker.js` som filnamn och klistra in innehållet från filen.
Uppdatera även schemat: öppna `.github/workflows/uppdatera-lunchmeny.yml`, tryck på pennan och ersätt innehållet med den nya versionen.
(Det nya schemat hanterar att personalen och menyhämtningen sparar samtidigt.)

### 2. Skapa en nyckel på GitHub
1. github.com → din profilbild → *Settings* → längst ner *Developer settings* → *Personal access tokens* → *Fine-grained tokens* → *Generate new token*.
2. Namn: `lunch-tv-backoffice`. Giltighet: längsta möjliga (1 år). Lägg en påminnelse i kalendern att göra en ny då.
3. *Repository access* → *Only select repositories* → välj `lunch-tv`.
4. *Permissions* → *Repository permissions* → *Contents* → **Read and write**, och *Actions* → **Read and write** (behövs för knappen *Hämta veckans meny från ICA*). Inget annat.
   Har du redan en nyckel utan *Actions*: öppna den under *Developer settings → Fine-grained tokens*, tryck *Edit*, lägg till *Actions: Read and write* och spara. Nyckeln behöver inte bytas.
5. *Generate token* och **kopiera den** (visas bara en gång).

### 3. Skapa funktionen på Cloudflare
1. Skapa ett gratis konto på [dash.cloudflare.com](https://dash.cloudflare.com).
2. *Workers & Pages* → *Create* → *Create Worker*. Namn: `lunch-tv`. Tryck *Deploy*.
3. Tryck *Edit code*, radera allt som står där, klistra in hela innehållet i `worker/worker.js` och tryck *Deploy*.
4. Gå till funktionens *Settings* → *Variables and Secrets* → *Add* och lägg in:

| Namn | Typ | Värde |
|---|---|---|
| `GITHUB_TOKEN` | Secret | nyckeln från steg 2 |
| `PIN` | Secret | koden personalen ska använda. Välj minst 8 tecken, gärna ett kort lösenord |
| `REPO` | Text | `DITT-ANVÄNDARNAMN/lunch-tv` |
| `BRANCH` | Text | `main` |
| `ALLOWED_ORIGIN` | Text | `https://DITT-ANVÄNDARNAMN.github.io` (utan snedstreck sist) |

5. Tryck *Deploy*. Funktionens adress står överst, ungefär `https://lunch-tv.NAMN.workers.dev`. Kopiera den.

### 4. Koppla ihop sidan med funktionen
Öppna `admin.html` på GitHub, tryck på pennan, hitta raden `api: "",` överst i skriptdelen och skriv adressen mellan citattecknen:
`api: "https://lunch-tv.NAMN.workers.dev",`. Tryck *Commit changes*.

### 5. Testa
Öppna `admin.html` på sidan, skriv koden, ändra något litet (till exempel lägg till ett hockeydatum), tryck *Spara* och kontrollera att ändringen syns på TV-sidan efter ett par minuter.

## Så använder personalen det

- **Hämta veckans meny:** Överst under *Slutsålt* och *Allergener* finns knappen *Hämta veckans meny från ICA*. Tryck på den när ICA lagt upp en ny meny. Efter 1–2 minuter står det "Klart! Menyn gäller vecka 45" och TV:n visar den. Står det att hämtningen misslyckades ligger den gamla menyn kvar. Spara först eventuella ändringar i andra flikar. Menyn hämtas annars automatiskt varje vardagsmorgon.
- **Streckkoder:** Skriv eller scanna EAN-koden för varje rätt (lunchrätter, frukost, brunch, hockey). Kontrollsiffran kontrolleras direkt och en förhandsvisning av streckkoden visas. Rätter utan kod visas som "Ingen streckkod" på kassasidan. Koden följer rättens namn, så en rätt som återkommer nästa vecka behåller sin kod. *Gemensam kod för lunchrätter som saknar egen kod* används om alla lunchrätter har samma artikel i kassan. Kassasidan beskrivs i `README.md`.
- **Slutsålt:** Fliken *Slutsålt* visar dagens lunch, veckans vegetariska, frukostraderna och hockeyraderna. Tryck *Markera slutsåld* på en rätt och sedan *Spara*.
  På TV:n blir rätten överstruken med en röd SLUTSÅLD-skylt inom ca 2 minuter. Allt nollställs automatiskt nästa dag, och *Finns igen* tar bort markeringen direkt.
- **Allergener:** Varje vecka hämtas nya rätter automatiskt. Öppna fliken *Allergener*, tryck på de allergener som varje rätt innehåller och tryck *Spara*.
  "Inga allergener" betyder att rätten inte innehåller något av de 14. En rätt som inte rörts visar "fråga personalen" på TV:n, aldrig "inga".
  Allergenerna är köksets ansvar och måste stämma med recepten.
- **Lunch:** Här ändrar ni lunchens tider och vilka dagar lunch serveras. Är rutan *Använd egna lunchtider* ikryssad gäller era tider, annars ICA:s.
- **Brunch:** Samma som frukost, för lördagsbrunchen (nu 07:00–15:00, 99:-, inkl gröt, ägg, bacon och våfflor). Priset är en egen siffra, så ändrar ni frukostpriset måste ni ändra det här också.
- **Stängt:** TV:n stänger automatiskt på svenska röda dagar och visar då "Stängt idag" med orsak och när ni öppnar igen (dagen före står "Stängt imorgon" längst ner). Under *Kommande röda dagar* trycker ni *Ha öppet* för att ha öppet en röd dag (och *Stäng igen* för att ångra).
  Under *Stäng andra dagar* lägger ni in egna stängda dagar, även flera dagar i rad, med valfri orsak. Dagar som passerat städas bort automatiskt. Julafton, Midsommarafton och Nyårsafton är inte röda dagar och måste läggas in som egna stängda dagar.
- **Frukost:** Ändra rader, priser, beskrivningar, tider och dagar (frukostskylten visar inga allergener). Använd pilarna för att ändra ordning.
- **Hockey:** Lägg till eller ta bort matchdatum, ändra matchstart, uppladdningstid, texter och priser.

Sidan varnar om något är osparat. Byter ni flik med osparade ändringar får ni en fråga först.

## Uppdatera funktionen när något nytt tillkommit

Har du redan satt upp backofficet och får en ny version av `worker/worker.js` (som när *Slutsålt*, *Lunch*, *Brunch*, *Stängt* och *Streckkoder* tillkom) måste den även bytas på Cloudflare, annars nekas sparandet av de nya flikarna:
*Workers & Pages* → din funktion `lunch-tv` → *Edit code* → radera allt, klistra in hela nya `worker.js` → *Deploy*. Variablerna och koden ligger kvar.

## Säkerhet

- Koden (`PIN`) är det enda som skyddar. Välj en kod som inte är lätt att gissa och byt den vid behov under *Variables and Secrets*. Funktionen bromsar felaktiga försök.
- Den som har koden kan ändra allergener, frukost och hockey, men ingenting annat i repot.
- Nyckeln kan när som helst tas bort på GitHub (*Developer settings*), då slutar sparandet fungera.

## Om något blir fel

| Meddelande | Orsak |
|---|---|
| "Backoffice är inte kopplat…" | `api:` i `admin.html` är tom (steg 4) |
| "Fel kod" | Koden stämmer inte med `PIN` i Cloudflare |
| "Otillåten avsändare" | `ALLOWED_ORIGIN` är fel. Ska vara `https://DITT-ANVÄNDARNAMN.github.io` |
| "GitHub svarade 401/403/404" | Nyckeln har gått ut eller saknar behörighet, eller `REPO` är fel (steg 2 och 3) |
| "Nyckeln saknar behörighet att starta hämtningen" | Lägg till *Actions: Read and write* på GitHub-nyckeln (steg 2) |
| "Någon annan sparade samtidigt" | Tryck *Spara* igen |
| "Ändringen sparades inte: …" | Något värde är ogiltigt, t.ex. en tid som inte är HH:MM. Texten säger vad |

Lunchrätter och lunchpriser hämtas fortfarande automatiskt från ICA:s sida och ändras inte i backofficet.


## Extra lunchrätter (rätter som inte finns på hemsidan)

Fliken **Lunch** → "Extra lunchrätter": välj datum, skriv rättens namn (och gärna en beskrivning), markera allergener och klicka **Lägg till rätten**. Klicka sedan **Spara**.

- Rätten visas på TV:n tillsammans med ICA:s rätter det datumet, även i veckovyn och i kassavyn (där finns den också i fliken Streckkoder under "Extra lunchrätter").
- Rätter med gammalt datum städas bort av sig själva.
- Är ICA:s meny för veckan inte uppdaterad visas bara era extra rätter för dagen.
- Efter uppdateringen måste `worker.js` klistras in på nytt i Cloudflare (Edit code → Deploy), annars nekas sparningen.

**Alltid på:** kryssa i "Alltid på" så visas rätten varje lunchdag (tills ni tar bort den), till exempel ett take away-alternativ. Fältet "Etikett" ger en liten grön text över rätten, t.ex. "Take away". Utan "Alltid på" väljer ni ett datum, och rätten försvinner av sig själv efteråt.

**Streckkoder i kassavyn:** rätter som har samma streckkod läggs ihop och delar på en kod. Det är praktiskt om ni använder en gemensam kod för alla lunchrätter (fältet "Gemensam kod för lunchrätter" under Streckkoder). Blir texten för liten på en iPad tar kassavyn bort fotraden och minskar rubriken, och lägger vid behov rätterna i två kolumner med dagen överst.

## Så är backoffice uppbyggt

Fem flikar: **Lunch**, **Frukost**, **Brunch**, **Hockey** och **Inställningar**.

- **Varje kategori-flik** innehåller alla rätter och drycker i kategorin, oavsett när de serveras. På samma kort ändrar ni namn (ICA:s lunchrätter är låsta), pris, **takeaway-pris**, streckkod (**äta här** och **ta med**, annan moms), bild, allergener och slutsåld. Frukost, Brunch och Hockey kan ni lägga till, ta bort och flytta rader i. Lunch har dessutom *Extra rätter och drycker* (t.ex. Kaffe, alltid på eller ett visst datum).
- **Inställningar** samlar:
  - **Tider och dagar** för Lunch, Frukost, Brunch och Hockey: när vyn visas på skylten, och under *Streckkoder i kassavyn* egna tider för när koderna kan användas i kassan (annars samma som skylten). För Hockey även matchdagar, uppladdning och matchstart.
  - **Stängt** (röda dagar och undantag).
  - **Egna allergener**: lägg till allergener utöver de 14 vanliga (t.ex. Bönor). De blir val på alla rätter och visas på skylten som en cirkel med första bokstaven. Sparas i `egnaallergener.json`.
  - **Utseende**: välj Klassiskt, Industriellt, Jul (granris, julkulor, snö) eller Asiatiskt (lyktor, bambu, körsbärsblom) (kort med förhandsvisning) för alla skärmar. `?tema=jul`, `?tema=asiatisk` eller `?tema=industri` i adressen används bara för förhandsgranskning.
  - **Ändra med Claude**: *Skapa fil för Claude* laddar ner en fil med instruktioner och alla nuvarande inställningar. Ladda upp den i Claude, beskriv ändringen och klistra in svaret under *Läs in ändringar från Claude*. Bara det som Claude ändrat läses in (flikar får •), inget sparas förrän ni trycker Spara.
- **Spara** sparar alla ändrade filer i alla flikar på en gång.
- **Bilder**: välj ur galleriet på rättens kort. Sparas i `bilder.json`.
- **Takeaway**: visas som "Ta med 79:-" intill ordinarie pris. Har rätten två streckkoder visar kassan **ÄTA HÄR** och **TA MED**. Rätter som delar streckkod får samma grå bakgrundsnyans i kassans dagvy.
- **Allergener** på frukost-, brunch- och hockeyrätter visas på skylten bara när ni fyllt i dem.
- **Skriv ut (A4)**: knappen högst upp på varje kategoriflik skriver ut menyn på en A4-sida (det som står i backoffice just nu, även osparat). På iPad: Dela → Skriv ut.
- **Ingen takeaway**: på varje rätts kort finns rutan *Ingen takeaway*. Då döljs takeaway-pris och takeaway-kod för rätten (skylten visar bara en kod och ett pris). Gäller alla kategorier och sparas i `lunch.json` (`ingenTa`). Flikarna Lunch, Frukost, Brunch och Hockey får därför alla en • när ni ändrar det, och Spara sparar allt på en gång.
- **Lunchrätterna per dag**: under Lunch är ICA-rätterna ordnade efter dag (måndag–fredag), och varje rätt visar vilken dag den serveras och ICA:s fulla text. Pris, takeaway-pris, eget visningsnamn och allergener sparas separat för varje dag (i `lunch.json` som t.ex. `"Dagens fångst@torsdag"`), så samma rätt på tisdag och torsdag kan ha olika pris. Befintliga gemensamma priser flyttas automatiskt till respektive dag första gången fliken öppnas. Streckkoder, bild, ingen takeaway och slutsåld följer fortfarande rättens namn.
- **Kassavyn: Äta här-kod + Ta med-knapp**: Äta här-koden syns direkt på varje rad. Ta med är en grön knapp med priset; ett tryck visar Ta med-koden stor över en 50 % mörkare bakgrund. Den stängs efter 15 sekunder eller vid nästa tryck. Ett tryck på Äta här-koden förstorar den på samma sätt.
- **Eget namn på ICA-rätter**: under ICA-rättens låsta namn finns fältet *Visas på TV:n som…*. Priser, streckkoder, allergener och slutsåld hör fortfarande ihop med ICA:s namn, så inget behöver göras om när ni byter visningsnamn. Sparas i `lunch.json` (`visning`).
- **Hämtning från ICA**: ICA blockerar GitHubs servrar (HTTP 403), så knappen och den dagliga hämtningen görs i stället av Cloudflare-Workern (klistra in nya `worker.js`). Vill ni ha automatisk hämtning varje vardag: Cloudflare → er Worker → Settings → Triggers → Cron Triggers → lägg till `30 4 * * 1-5` (och gärna `30 8 * * 1-5`). Blockerar ICA även Cloudflare: *Kontrollera hämtningen* visar då raden ur GitHubs logg. Reservväg som alltid fungerar: *Klistra in menyn manuellt* (öppna ICA:s lunchsida, markera allt, kopiera, klistra in).
- **Hämta veckans meny**: visar en varning om menyn inte är för innevarande vecka. *Kontrollera hämtningen* visar de senaste körningarna (lyckades/misslyckades). Misslyckas de: öppna GitHub → Actions → senaste körningen. Får Workern inte läsa körningarna saknar GitHub-nyckeln behörigheten *Actions: Read and write*.
- Nya filer att ladda upp: `bilder.json`, `utseende.json` och `egnaallergener.json` (kan skapas första gången ni sparar). Klistra in nya `worker/worker.js` i Cloudflare (Edit code → Deploy), annars nekas de nya fälten när ni sparar.


## Datumstyrda teman

Under **Inställningar → Utseende** väljer ni först **standardtemat**. Det är det som skylten och kassan har när inget annat pågår och som de går tillbaka till efter en period.

Under **Datumstyrda teman** trycker ni **+ Lägg till period**, väljer tema, startdatum och slutdatum (till och med). Exempel: Jul 1 december–6 januari. Lämnar ni slutdatum tomt gäller temat tills vidare. Överlappar perioder gäller den som startade senast. Varje rad visar Pågår nu, Kommande eller Avslutad. Skylten byter tema av sig själv vid midnatt, ingen omstart behövs. Glöm inte **Spara**.


## Utskrift

**Skriv ut menyn (A4)** ger alltid en enda sida: innehållet krymps automatiskt om det är långt. ICA Focus-loggan sitter uppe till höger.

## Många rätter en dag

När en dag har upp mot 10 rätter delas listan automatiskt i två kolumner på TV:n, och i kassan läggs rätterna med gemensam streckkod i två kolumner. Blir det ändå för trångt döljs raderna "Allergener: fråga personalen" och en gemensam notis visas längst ner. Rätter med angivna allergener visar dem som vanligt.


## Ändra tider för en enskild dag

Under **Inställningar → Tider och dagar** finns **Ändrade tider för enskilda dagar**. Där väljer ni datum (och eventuellt "till och med"), vad det gäller (Frukost, Brunch eller Lunch) och om det serveras med andra tider eller inte alls. Ändringen går före de vanliga tiderna och dagarna och gäller bara de datum ni valt. Gamla ändringar rensas bort automatiskt.

- **Brunchen slutar 12:00 en lördag, lunch från 12:00:** lägg in Brunch 07:00–12:00 och Lunch 12:00–14:30 för det datumet. Lägg en rätt med samma datum under Lunch → Egna rätter så att lunchen har något att visa.
- **Frukost eller lunch en söndag:** lägg in tjänsten med tider för det datumet.
- **Serveras inte:** välj "Serveras inte".

Skylten och kassan byter vy efter de ändrade tiderna, och fotraden visar dagens tider. Kräver att worker.js är uppdaterad i Cloudflare.

## Utskrift följer veckans standard

Utskriften av lunchmenyn visar veckans rätter per veckodag. Rätter med eget datum (t.ex. Koizen en fredag) står bara under den dagen, och rätter med datum utanför veckan skrivs inte ut. Rätter som är avstängda ett visst datum utelämnas den dagen. "Alltid på Focus" visar bara de rätter som alltid serveras.

## Stäng av rätter vissa datum

Under **Lunch → Stäng av rätter vissa datum** väljer ni en rätt (ICA-rätt, veckans vegetariska eller en egen rätt), ett datum och eventuellt "till och med". Rätten visas då inte på skylten, i kassan eller på utskriften de dagarna, och kommer tillbaka efteråt. Gamla avstängningar rensas automatiskt. Sparas i lunch.json (dolda). Kräver att worker.js är uppdaterad i Cloudflare.

## Nyårstema

Under **Inställningar → Utseende** finns temat **Nyår**: svart och lila skylt med guld och silver, ett diskret art deco-mönster och små gnistor. Det passar en festmeny utan att visa något specifikt. Använd gärna **Datumstyrda teman** för att lägga in det t.ex. 28 december till 2 januari. Kräver uppdaterad worker.js i Cloudflare.

## Brunch och frukost: enskilda rätter med datum

Under **Brunch** (och **Frukost**) lägger ni till en enskild rätt med **+ Lägg till rad**. På varje rad finns ett avsnitt **Datum**:

- **Visas från / Visas till och med**: raden syns bara de datumen (t.ex. en julskinka 26–27 december). Lämnar ni det tomt syns raden alla brunchdagar.
- **Dölj vissa datum**: välj ett datum (och eventuellt "till och med") och tryck **+ Dölj**. Raden försvinner då från skylten, kassan och streckkoderna de dagarna och kommer tillbaka efteråt. Ta bort ett datum med **Ta bort**.
- **Slutsåld**: knappen **Slutsåld** på raden (eller fliken Slutsåld) gör att rätten står överstruken med röd **SLUTSÅLD** på skylten. Slutsåld gäller bara den dagen. Rader som är dolda idag listas inte under Slutsåld.

Sparas i brunch.json / frukost.json (`visa` och `dölj` per rad). Kräver att worker.js är uppdaterad i Cloudflare.

## Avvikande pris en dag

Det stora priset uppe till höger (t.ex. 129:-) är ordinarie lunchpris. Om en av dagens rätter har ett annat pris (t.ex. en extra rätt med datum och pris 179:-) döljs det stora priset den dagen. I stället visas priset på varje rad, och rader utan eget pris får ordinarie pris utskrivet. Det gäller alla skärmar (dagsvy, veckovy och kassavy). I veckovyn räcker det att en dag den veckan avviker. Inget behöver ställas in. "Alltid på Focus" räknas inte med.

## Reklam när det är stängt (bilder och filmer)

Under **Inställningar → Reklam när det är stängt** lägger ni in bilder och filmer som visas på skärmen växelvis med menyn. Menyn visas i t.ex. 20 sekunder, sedan en bild i taget (t.ex. 10 sekunder var), och så börjar det om.

- **Slå på reklam** och välj om bilderna ska visas bara när restaurangen är stängd (då visas veckomenyn eller "Välkommen åter" mellan bilderna) eller hela tiden. Kassavyn på iPad visar aldrig reklam.
- **+ Lägg till bild eller film**: jpg, png, webp, gif, mp4 eller webm, max 20 MB per fil. Stora bilder förminskas automatiskt. Filmer spelas utan ljud, och antal sekunder fylls i från filmens längd (ändra om ni vill korta ner den). Filmer över 20 MB måste komprimeras först (t.ex. 1080p).
- Varje bild kan ha egna **sekunder**, **visas från/till** (datum) och kan stängas av utan att tas bort. Ordningen ändras med Upp/Ner.
- Filen laddas upp direkt, men listan och inställningarna börjar gälla först när ni trycker **Spara**. **Ta bort** raderar filen när ni sparar.
- Alla skärmar växlar i takt, eftersom växlingen styrs av klockan. Det kan ta ca 2 minuter innan en ny bild syns.
- **Förhandsgranska** öppnar skylten med reklamen påslagen oavsett öppettider.

Kräver att worker.js är uppdaterad i Cloudflare (Edit code → Deploy) och att nyckeln på GitHub har skrivrättighet (Contents: Read and write, som den redan har). Filerna hamnar i mappen `media` på GitHub och inställningarna i `reklam.json`.
