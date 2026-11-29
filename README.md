# Můj bucket list

Soukromá responzivní webová aplikace pro ukládání míst, která chceš navštívit.

## Požadavky

- Node.js 20 nebo novější
- účet Supabase (bezplatný tarif pro začátek stačí)
- Visual Studio Code

## 1. Instalace projektu

Rozbal ZIP, otevři složku `muj-atlas` ve Visual Studio Code a v terminálu spusť:

```bash
npm install
```

## 2. Vytvoření Supabase projektu

1. Otevři https://supabase.com/ a vytvoř nový projekt.
2. V projektu otevři **SQL Editor**.
3. Vlož celý obsah souboru `supabase/schema.sql` a spusť jej.
4. V **Project Settings → API** (nebo Connect) najdi Project URL a veřejný anon/publishable key.
5. V kořenové složce projektu vytvoř soubor `.env` (zkopíruj `.env.example`) a doplň:

```env
VITE_SUPABASE_URL=https://TVUJ-PROJEKT.supabase.co
VITE_SUPABASE_ANON_KEY=TVUJ_VEREJNY_KLIC
```

Používej pouze veřejný anon/publishable klíč. **Nikdy nevkládej `service_role` nebo secret key do frontendové aplikace.** Přístup k datům chrání Row Level Security v databázi.

## 3. Nastavení registrace

V Supabase otevři **Authentication → Providers → Email** a ponech povolené přihlášení e-mailem a heslem.

Pro první registraci může Supabase vyžadovat potvrzení e-mailu. V **Authentication → URL Configuration** při lokálním testování nastav Site URL na:

`http://localhost:5173`

Do Redirect URLs přidej také:

`http://localhost:5173/**`

## 4. Spuštění

Po vytvoření `.env` spusť:

```bash
npm run dev
```

Otevři adresu, kterou vypíše Vite, obvykle:

`http://localhost:5173`

Po změně `.env` vývojový server zastav a znovu spusť.

## 5. Co aktuální verze umí

- registrace a přihlášení e-mailem a heslem přes Supabase
- mapa OpenStreetMap přes Leaflet
- přidání místa formulářem
- přidání místa kliknutím do mapy (souřadnice se předvyplní)
- seznam míst, vyhledávání a filtry podle kategorie, stavu návštěvy a země
- samostatný profil místa s fotografiemi, poznámkami a odkazem; editace se otevírá až z profilu
- editace a mazání vlastních míst
- kategorie a stav návštěvy
- responzivní rozložení pro počítač a mobil

## 6. Co zatím není hotové

V dalších etapách lze doplnit export dat, případně automatické dohledávání souřadnic podle názvu. Vlastní tematické seznamy a plánování výletů nejsou součástí záměru aplikace.

## 7. Mapové podklady

Výchozí dlaždice používají veřejný standardní server OpenStreetMap. Je určený pro běžné použití s přiměřenou zátěží; aplikace musí zobrazovat atribuci. Pro větší provoz nebo produkční nároky je potřeba zvolit vhodného poskytovatele dlaždic a dodržovat jeho podmínky.

## 8. Nasazení

Po ověření lokální verze projekt nahraj na GitHub a připoj repozitář v Cloudflare Pages. Build command je `npm run build`, výstupní složka `dist`. V nastavení Cloudflare Pages přidej proměnné `VITE_SUPABASE_URL` a `VITE_SUPABASE_ANON_KEY`. Potom přidej produkční doménu do Supabase Authentication → URL Configuration.


## Kategorie v aktuální verzi

Tramvaje, Lanovka, Železniční trať, Železniční vozidlo, Metro, Trolejbus, Autobus, Urbex, Architektura, Rozhledna, Příroda, Gastronomie a Ostatní. Kategorie se používají při přidávání míst i jako filtr v seznamu.


## Fotografie a automatické určení země

Nová verze umí přidávat k místům více fotografií (obrázky do 10 MB). Fotografie se ukládají do soukromého Supabase Storage bucketu `place-photos`; přístup je omezený na přihlášeného uživatele. Při aktualizaci databázového nastavení spusť v Supabase SQL Editoru celý obsah `supabase/schema.sql` (skript používá `if exists` / `if not exists` a lze jej spustit opakovaně). Tím se vytvoří i bucket a pravidla přístupu k fotografiím.

Zemi aplikace zkouší automaticky určit ze souřadnic pomocí reverzního geokódování OpenStreetMap Nominatim. Výsledek je možné ručně změnit. Pokud služba není dostupná nebo polohu nerozpozná, zemi vyber ručně.

Ovládání mapy: levý klik otevře formulář pro nové místo; dvojklik levým tlačítkem přiblíží mapu; dvojklik pravým tlačítkem mapu oddálí.


## Profil místa a filtr podle země

Kliknutí na značku v mapě nebo na položku v seznamu otevře profil místa. Profil zobrazuje kategorii, stav návštěvy, lokalitu, fotografie, poznámky, zdrojový odkaz a souřadnice. Změny se provádějí až po stisknutí tlačítka „Upravit místo“. Filtr země se automaticky sestavuje ze zemí, které jsou uloženy u tvých míst.


## Novinky ve verzi 6

- Na desktopu lze přidat místo pravým tlačítkem do mapy.
- Vyhledávání míst v mapě využívá Nominatim / OpenStreetMap. Po výběru výsledku lze místo rovnou přidat do seznamu.
- Odkazy na mapy se parsují z běžných formátů Google Maps, Mapy.com/Mapy.cz, OpenStreetMap a některých dalších služeb, pokud URL obsahuje souřadnice. Zkrácené odkazy, které souřadnice neobsahují, je nutné nejprve otevřít a zkopírovat úplnou adresu.
- Fotografie lze vyhledat na Wikimedia Commons a vybrané snímky uložit do soukromého Supabase Storage. Aplikace uchovává údaje o autorovi, licenci a zdroji.
- Mobilní rozhraní má skrytý horní pruh a nadpisy seznamu; tlačítka Přidat místo a Hledat místo jsou vedle sebe.

### Databázová úprava pro fotografie z Wikimedia Commons

Před nasazením verze 6 spusť v Supabase Dashboard → SQL Editor soubor `supabase/migration_photo_credits.sql`. Přidá sloupec pro uchování autorství a licencí vybraných fotografií. Ostatní databázové tabulky a uložená místa se nemění.

Poznámka: vyhledávání využívá veřejné služby Nominatim a Wikimedia Commons. Jejich dostupnost a limity se řídí pravidly těchto služeb.
