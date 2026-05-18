# Alfonso

Chrome extension pro vizuální anotace webových stránek s přímou integrací do Claude Code.

Klikneš na prvek, napíšeš co chceš změnit — Claude to dostane přes MCP a rovnou upraví soubory v projektu.

---

## Jak to funguje

```
Otevřeš stránku v Chrome
        ↓
Klikneš na prvek → napíšeš změnu → Uložit
        ↓
Alfonso pošle anotaci na lokální MCP server (port 3333)
        ↓
Anotace se zapíše do ~/.alfonso/queue.json
        ↓
Claude Code čte queue přes MCP a provede úpravy v souborech projektu
```

---

## Instalace (jednorázově)

### 1. Závislosti serveru

Alfonso používá lokální Node.js server který přijímá anotace z Chrome a předává je Claude Code přes MCP. Před prvním spuštěním nainstaluj závislosti:

```bash
cd /path-to/Alfonso/server
npm install
```

### 2. Chrome extension

1. Otevři `chrome://extensions/`
2. Zapni **Developer mode** (vpravo nahoře)
3. Klikni **Load unpacked**
4. Vyber složku s projektem (kde je `manifest.json`)

### 3. Claude Code plugin

Otevři Claude Code → **Customize → Plugins → Add** a zadej cestu ke složce `alfonso/`:

```
/path-to/Alfonso/alfonso
```

Nebo nahrej `alfonso-orchestrator.zip`.

---

## Použití

1. V Chrome klikni na ikonu **A/** → **Spustit anotace**
2. Najeď na prvek, klikni, napiš změnu → **Uložit** (`Cmd+Enter`)
3. V Claude Code spusť příkaz:

| Příkaz | Co dělá |
|--------|---------|
| `/alfonso` | Zkontroluje zda server běží |
| `/alfonso work /cesta/k/projektu` | Zpracuje všechny čekající anotace |
| `/alfonso watch /cesta/k/projektu` | Sleduje frontu a zpracovává průběžně |
| `/alfonso help` | Nápověda |

### Klávesy v extension

| Klávesa | Akce |
|---------|------|
| `Cmd+Enter` | Uložit anotaci |
| `ESC` | Zavřít dialog / ukončit anotační režim |

---

## Struktura projektu

```
Alfonso/
├── manifest.json        # Chrome extension (Manifest V3)
├── content.js           # Logika anotací (injektováno do stránky)
├── content.css          # Styly — highlight, dialogy, odznaky
├── popup.html           # UI popup v Chrome toolbaru
├── popup.js             # Logika popupu
├── icons/               # Ikony extension
├── server/
│   ├── index.js         # MCP + HTTP server (port 3333)
│   └── package.json
└── alfonso/             # Claude Code plugin
```

---

## Technické detaily

- MCP server port: `3333`
- Fronta: `~/.alfonso/queue.json` (přežije restart serveru)
- MCP nástroje: `get_annotations`, `resolve_annotation`, `resolve_all_annotations`
