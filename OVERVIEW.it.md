# Ritmo consumo

Ritmo consumo mostra quanto resta di ogni limite di consumo dei provider AI e se stai usando il limite più in fretta o più piano del ritmo uniforme fino al rinnovo.

## Come funziona

Paseo raccoglie già i dati di consumo per ogni provider e Ritmo consumo legge gli stessi dati. Aggiunge due fonti che Paseo non ha.

- OpenRouter. Trova le chiavi OpenRouter già configurate nei provider di Paseo o in OpenCode e chiede a openrouter.ai il limite, il credito e la spesa di ogni chiave. La chiave viene mandata solo a OpenRouter.
- Codex avviato con un comando personalizzato. Esegue lo stesso comando come `app-server`, gli chiede i limiti e lo chiude.

Riusa l'ultima lettura per 30 secondi. Se un provider non risponde, resta il suo ultimo dato buono con la sua ora e gli altri si vedono lo stesso.

Sul computer che esegue il daemon scrive due file in `~/.paseo/plugin-data/usage-pace`, `last.json` con l'ultima lettura, senza indirizzi email né chiavi, e `config.json` con i limiti che fissi. Una scelta salvata dalla prima versione in `ritmo-consumo` viene copiata lì una volta.

## Cosa mostra

- Claude, Codex, OpenRouter, Antigravity, OpenCode Go e ogni altro provider che Paseo sa leggere. I profili con lo stesso account contano una volta sola. Gli strumenti attivi che non comunicano un limite sono elencati come tali.
- Una barra per ogni finestra di consumo. La barra parte piena e si svuota man mano che usi il limite. La parte piena è ciò che resta.
- La lineetta del ritmo: un segno sottile sulla barra. Indica dove sarebbe il rimanente se consumassi il limite a ritmo uniforme fino al rinnovo.
- Il tempo al rinnovo, e l'orario esatto quando tocchi la riga.
- Una schermata completa con tutti i provider e tutte le finestre, ognuna con la sua barra, la sua lineetta e il suo conto alla rovescia.
- I saldi, come il credito OpenRouter o i crediti Codex, in cifre.
- Una riga in fondo alla sidebar per ogni limite o saldo che fissi, con quanto ne resta e il tempo al rinnovo. Ne fissi quanti ne vuoi con il tasto destro sulla riga, con una pressione lunga sul telefono, o toccando un limite nella pagina. Il tasto destro su un limite mostra solo quello, finché non fai tornare gli altri. La pillola sopra ogni chat mostra il limite fissato dello strumento che la fa girare, oppure il primo.
- Un pulsante di aggiornamento per tutto e uno per ogni provider.
- Quando la lettura dei consumi è spenta in Paseo, un avviso e un pulsante che la riaccende. Cambia l'impostazione di Paseo `daemon.usage.enabled` e non serve riavviare.

Colori: la barra segue il tuo ritmo. È verde finché non superi la lineetta, vira al giallo quando la superi e al rosso quando la superi di molto, con il tratto mancante sbiadito. Senza dati non c'è né barra né colore. Tutta la pillola sopra la chat è riempita con un mesh gradient pastello animato di quel colore; se l'app non lo permette, il gradiente resta nell'icona.

## Lingue

Inglese, italiano, spagnolo, francese, tedesco, portoghese, giapponese, cinese semplificato, coreano, russo, olandese, polacco e turco. Quando Paseo è in inglese perché non ha la lingua del dispositivo, il plugin usa quella del dispositivo.

## Requisiti

- Paseo 0.18.2 o successivo.
- Sulle versioni di Paseo senza i consumi nell'SDK serve il comando `paseo` con il sottocomando `usage ls`. Il plugin trova quello incluso nell'app desktop su macOS, Windows e Linux, oppure quello nel PATH, in `~/.local/bin`, `/opt/homebrew/bin` o `/usr/local/bin`.
- La riga integrata di consumo in sidebar mostra le stesse informazioni. Per evitare due righe, disattiva "Summary in sidebar" in Settings > Usage.

## Limiti noti

- Le traduzioni non sono state riviste da madrelingua.
- Uno strumento che non comunica un limite, come OpenCode senza OpenCode Go, non ha un numero.
- Antigravity si legge solo quando lo chiedi, perché la lettura avvia il comando di Antigravity.

## Come si differenzia da quello integrato

- Il misuratore integrato mostra la percentuale consumata, che sale. Non dice se sei in anticipo o in ritardo sul ritmo.
- Ritmo consumo mostra il rimanente, che scende, con una lineetta del ritmo che indica se sei in anticipo o in ritardo rispetto al ritmo uniforme.
- Ritmo consumo mostra il tempo al rinnovo accanto alla barra.
- Ritmo consumo mostra tutti i provider in un posto solo.
