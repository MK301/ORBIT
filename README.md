# Orbit

[Otevřít webové demo](https://mk301.github.io/ORBIT/)

České pracovní prostředí s chatem, textovým editorem a přehledem úrovní logů. GitHub Pages zobrazuje pouze předem připravené odpovědi. Nepotřebuje API klíč. Historie chatu se ukládá do úložiště prohlížeče, které mohou sdílet další stránky stejného původu. Do dema nevkládej citlivá data.

## Vercel

1. V [novém projektu Vercelu](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2FMK301%2FORBIT) importuj `MK301/ORBIT` z GitHubu. Ponech kořen repozitáře a předvolbu **Other**. Sestavení i výstupní složku určuje `vercel.json`.
2. V **Environment Variables** pouze pro **Production** nastav `ORBIT_PASSWORD` (unikátní náhodné heslo, minimálně 16 znaků) a `ORCAROUTER_API_KEY` (klíč OrcaRouteru). Obě hodnoty označ jako **Sensitive**. Nepřidávej je do GitHubu. Volitelná proměnná `ORBIT_MODEL` mění výchozí model `deepseek/deepseek-v4-flash-vision-exp`.
3. Zvol **Deploy**. Po změně proměnných je nutné nové nasazení. Starší nasazení mají vlastní konfiguraci, při výměně klíče ho zruš i u poskytovatele.
4. Na adrese nasazení zadej heslo k Orbitu, nikoli klíč. Přihlášení nečerpá kredit; první odeslaná zpráva ověří přístup k modelu a může být zpoplatněna. Odhlášení najdeš v záložce **API**.

Statické soubory jsou veřejné. Serverová funkce ověřuje heslo při každém požadavku přes HTTPS. Heslo i historii drží aplikace jen v paměti stránky. API klíč se do prohlížeče neposílá. Pro omezení nákladů nastav limit kreditu u poskytovatele a omezení požadavků pro `/api/orbit` ve Vercel Firewallu.

## Lokální spuštění

1. Nainstaluj Node.js 22 nebo novější a stáhni nebo naklonuj tento repozitář.
2. Ve Windows otevři `Spustit.cmd`, případně v adresáři projektu spusť `node server.mjs`.
3. Otevři [Orbit na tomto počítači](http://127.0.0.1:4174). V záložce **API** zkontroluj adresu poskytovatele a model, vlož vlastní klíč a zvol **Otestovat a připojit**.

Backend podporuje textové Chat Completions kompatibilní s OpenAI. Test i zprávy mohou být zpoplatněné. Klíč uchovává server v paměti do odpojení nebo ukončení. Server je určen pro jednoho uživatele na důvěryhodném počítači, nevystavuj ho do sítě.

Každá zpráva odešle poskytovateli celý aktivní chat. Obsah editoru se přenese pouze tehdy, když ho vložíš do zprávy a odešleš. Editor nepřepisuje původní soubor; změny si před zavřením stáhni.
