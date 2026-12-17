# Orbit

[Otevřít webové demo](https://mk301.github.io/ORBIT/)

České pracovní prostředí s chatem, textovým editorem a přehledem úrovní logů. GitHub Pages zobrazuje pouze předem připravené odpovědi. Nepotřebuje API klíč. Historie chatu se ukládá do úložiště prohlížeče, které mohou sdílet další stránky stejného původu. Do dema nevkládej citlivá data.

## Vercel

1. V [novém projektu Vercelu](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2FMK301%2FORBIT) importuj `MK301/ORBIT` z GitHubu. Ponech kořen repozitáře a předvolbu **Other**. Sestavení i výstupní složku určuje `vercel.json`.
2. V **Environment Variables** pouze pro **Production** nastav `ORBIT_PASSWORD` (unikátní náhodné heslo, minimálně 16 znaků) a alespoň jednoho poskytovatele níže. Heslo i klíče označ jako **Sensitive**. Nepřidávej je do GitHubu.
3. Zvol **Deploy**. Po změně proměnných je nutné nové nasazení. Starší nasazení mají vlastní konfiguraci, při výměně klíče ho zruš i u poskytovatele.
4. Na adrese nasazení zadej heslo k Orbitu, nikoli klíč. Přihlášení nečerpá kredit; první odeslaná zpráva ověří přístup k modelu a může být zpoplatněna. Odhlášení najdeš v záložce **API**.

### Poskytovatelé na Vercelu

- **OrcaRouter:** `ORCAROUTER_API_KEY` a volitelně `ORBIT_MODEL` (výchozí `deepseek/deepseek-v4-flash-vision-exp`).
- **Azure OpenAI / Microsoft Foundry:** `AZURE_OPENAI_ENDPOINT` ve tvaru `https://NAZEV.services.ai.azure.com/openai/v1` nebo `https://NAZEV.openai.azure.com`, `AZURE_OPENAI_API_KEY` ze stejného prostředku a volitelně `AZURE_OPENAI_DEPLOYMENT` (výchozí `gpt-6.3-astra`). Použij název nasazení, ne adresu projektu `/api/projects/...`. Nasazení musí podporovat Responses API a ověřování klíčem. Přihlášení přes Entra ID není součástí této integrace.

Pokud nastavíš oba poskytovatele, Orbit začne s OrcaRouterem. V záložce **API** změň model pro nový chat. Otevření chatu z historie obnoví původní model. Každý požadavek obsahuje celou konverzaci daného chatu. Pro Azure aplikace nastavuje `store: false`.

Azure odpovědi se zobrazují průběžně. Po 240 sekundách Orbit ukončí požadavek. Při přerušení zůstane přijatá část viditelná, ale do dalších zpráv se nepřidá. Pro nastavenou délku funkce 300 sekund na tarifu Hobby použij Vercel Fluid Compute.

Statické soubory jsou veřejné. Serverová funkce ověřuje heslo při každém požadavku přes HTTPS. Heslo i historii drží aplikace jen v paměti stránky. API klíče se do prohlížeče neposílají. Pro omezení nákladů nastav limit kreditu u poskytovatele a omezení požadavků pro `/api/orbit` ve Vercel Firewallu.

## Lokální spuštění

1. Nainstaluj Node.js 22 nebo novější a stáhni nebo naklonuj tento repozitář.
2. Ve Windows otevři `Spustit.cmd`, případně v adresáři projektu spusť `node server.mjs`.
3. Otevři [Orbit na tomto počítači](http://127.0.0.1:4174). V záložce **API** zkontroluj adresu poskytovatele a model, vlož vlastní klíč a zvol **Otestovat a připojit**.

Backend podporuje textové Chat Completions kompatibilní s OpenAI. Test i zprávy mohou být zpoplatněné. Klíč uchovává server v paměti do odpojení nebo ukončení. Server je určen pro jednoho uživatele na důvěryhodném počítači, nevystavuj ho do sítě.

Každá zpráva odešle poskytovateli celý aktivní chat. Obsah editoru se přenese pouze tehdy, když ho vložíš do zprávy a odešleš. Editor nepřepisuje původní soubor; změny si před zavřením stáhni.
