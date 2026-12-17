# Orbit

[Otevřít webové demo](https://mk301.github.io/ORBIT/)

České pracovní prostředí s chatem, textovým editorem a přehledem úrovní logů. GitHub Pages zobrazuje pouze předem připravené odpovědi. Nepotřebuje API klíč. Historie chatu se ukládá do úložiště prohlížeče, které mohou sdílet další stránky stejného původu. Do dema nevkládej citlivá data.

## Lokální spuštění

1. Nainstaluj Node.js 22 nebo novější a stáhni nebo naklonuj tento repozitář.
2. Ve Windows otevři `Spustit.cmd`, případně v adresáři projektu spusť `node server.mjs`.
3. Otevři [Orbit na tomto počítači](http://127.0.0.1:4174). V záložce **API** zkontroluj adresu poskytovatele a model, vlož vlastní klíč a zvol **Otestovat a připojit**.

Backend podporuje textové Chat Completions kompatibilní s OpenAI. Test i zprávy mohou být zpoplatněné. Klíč uchovává server v paměti do odpojení nebo ukončení. Server je určen pro jednoho uživatele na důvěryhodném počítači, nevystavuj ho do sítě.

Každá zpráva odešle poskytovateli celý aktivní chat. Obsah editoru se přenese pouze tehdy, když ho vložíš do zprávy a odešleš. Editor nepřepisuje původní soubor; změny si před zavřením stáhni.
