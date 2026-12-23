# Folkbranch 1.12.0 · 2026-12-24

L’albero a portata di mano. Anche offline.

### Sul telefono, sul tablet e sul computer

Tocca un ritratto per aprire la scheda. Per spostarla, tieni premuto il ritratto finché la scheda si solleva, poi trascinala. Scorri le schede di lato. Gli elenchi lunghi si aprono in un pannello che puoi chiudere trascinandolo verso il basso.

Quando ruoti il tablet, i pannelli non si sovrappongono più. La tastiera lascia visibile la riga che stai scrivendo. Sul computer, seleziona il testo per formattarlo. Dal menu Altro puoi spostare un paragrafo, trasformarlo in un titolo o aggiungere una fonte.

### Senza rete o con una connessione lenta

Prima di partire, apri l’albero e aspetta che i file siano pronti. Lascia aperta la scheda del browser. Potrai esplorare l’albero, usare le finestre già aperte e salvare il grafico in PDF per stamparlo o in PNG per condividerlo.

Se correggi un nome senza rete, lascia aperta la scheda finché la connessione non torna e la modifica viene salvata. Se una foto non si carica, l’app riprova. Puoi ricaricare i dati mancanti direttamente nella finestra interessata.

Per riaprire l’archivio di famiglia o ricaricare la pagina serve internet. Una volta pronta, la demo si può riaprire offline sullo stesso dispositivo. Ricaricandola si ripristina la famiglia iniziale.

### Altre novità dell’albero e dell’archivio

- I parenti sono disposti più vicini tra loro. Linee più corte rendono più facile seguire un ramo ed evitano incroci negli alberi semplici.
- I nomi sono allineati sopra date compatte. Tocca un marcatore del genogramma per vederne i dettagli.
- Gli alberi grandi caricano prima i ritratti visibili e rispondono più velocemente quando fai zoom.
- La ricerca mostra la prima schermata di risultati e ne carica altri mentre scorri. Gli elenchi di persone mostrano ritratti e anni, e puoi cercare per nome, cognome da nubile o anno.
- La Cronologia mostra cosa è cambiato. Notifiche più compatte ti permettono di annullare la modifica che descrivono.
- Scegli tra 48 nuovi marcatori del genogramma, inclusi legami familiari, punti di forza e fede.
- Esporta il tuo albero genealogico in GEDCOM 7.0 o 5.5.1.
- Con i permessi di modifica, la chat IA e MCP possono ora leggere e modificare i campi aggiuntivi dei fatti e le fonti. Non ricevono i marcatori sensibili delle schede personali.
- Puoi collegare di nuovo Yandex ID in Il mio account. Grazie a `dpolyakov`.

### Aggiornamento

- Esegui di nuovo il programma di installazione oppure lancia `docker compose pull && docker compose up -d` nella tua cartella Compose esistente. Mantieni lo stesso volume dei dati.
- Per un servizio Railway basato sull’immagine pronta, usa il pulsante di aggiornamento dell’immagine nelle impostazioni del servizio. Se Railway o Render compila dal tuo repository, aggiorna prima la tua copia.
- Puoi aggiornare direttamente dalle versioni comprese tra la 0.1.0 e la 1.11.0. Non occorre migrare il database.
- I livelli nascosti dell’albero restano nascosti. Se avevi nascosto Ruoli in famiglia, anche Legame con la famiglia parte nascosto. Se avevi nascosto Identità, fede, nome, i nuovi livelli Fede e religione e Sessualità e genere partono nascosti. Puoi riattivarli nei Livelli.
- Controlla la visibilità dei marcatori prima di tornare a una versione precedente. La versione 1.11.0 può mostrare ai lettori un marcatore LGBTQ+ o Transgender che avevi condiviso con loro in precedenza.

### Sicurezza

- **Solo editor.** I lettori non possono più vedere i marcatori LGBTQ+ o Transgender, anche se un editor aveva scelto in precedenza «Anche i lettori». La stessa restrizione vale per tutti i marcatori in Sessualità e genere, compresi quelli personalizzati, e per il marcatore Testimoni di Geova.
- Il server filtra questi marcatori dalle viste di sola lettura e rifiuta le richieste di condividerli con i lettori. Il proprietario deve abilitare i marcatori integrati di sessualità e genere in Impostazioni prima che gli editor possano usarli.
- **Sicurezza delle dipendenze.** Vite è stato aggiornato da 8.3.5 a 8.3.7 in risposta a un avviso di sicurezza. È stata rimossa l’eccezione per `GHSA-fc5q-39xc-vjpf`. Un controllo quotidiano delle dipendenze ora segnala le vulnerabilità alte e critiche.

### Aggiunto

- **48 nuovi marcatori portano il totale a 128.** Coprono fede, sessualità e genere, legami familiari, punti di forza personali, salute e radici — ad esempio custodire le tradizioni di famiglia, accogliere parenti in casa, convivere con il diabete e conservare la lingua d’origine.
- Tre nuovi gruppi ti aiutano a trovare i marcatori per argomento: Punti di forza, Fede e religione e Sessualità e genere.
- **L’esportazione in GEDCOM 7.0** è disponibile accanto alla 5.5.1. Le citazioni delle fonti collegano ai relativi record di fonte, e nomi e note conservano i caratteri `@` letterali.
- Il caricamento delle foto mostra l’avanzamento e il pulsante «Annulla». Chiudi la scheda per seguire il caricamento in una notifica.
- La Cronologia ti permette di confrontare i paragrafi cambiati in una biografia.

### Modificato

- **Disposizione dell’albero.** I figli siedono più vicino al centro della linea dei genitori. Il layout tiene uniti i rami e riduce le pieghe nelle linee di collegamento. Le famiglie complesse possono comunque avere incroci.
- Nomi e date occupano righe separate. Le date brevi mantengono le etichette compatte, mentre la scheda della persona offre tutti i dettagli completi.
- L’albero richiede insieme i ritratti visibili. Calcola l’ordine delle famiglie grandi in un processo in background e disegna l’albero in passaggi più piccoli.
- I ritratti sono disponibili in cinque dimensioni, da 32 a 512 pixel. Quando fai zoom in avanti, l’immagine attuale resta visibile finché non è pronta quella più nitida.
- La schermata di caricamento mostra il passaggio corrente e una barra di avanzamento. Aperto l’albero, l’app carica gli altri pannelli in background.
- La ricerca mostra la prima schermata di risultati e ne carica altri mentre scorri. Gli elenchi di persone mostrano ritratti e anni, e puoi cercare per nome, cognome da nubile o anno.
- **Navigazione su telefono.** La barra inferiore contiene Cerca, Chi mostrare, l’assistente, Revisione e Altro. Il menu Altro mostra lo stato di salvataggio e porta a Informazioni su Folkbranch.
- Menu e piccole schede restano dentro lo schermo. Aprire un altro menu chiude il precedente. Sugli schermi touch puoi scorrere con il dito tra le schede per raggiungere quelle oltre il bordo.
- **Modifica.** Il menu del blocco raggruppa tutte le azioni sul paragrafo. Su telefono puoi aprire l’elenco delle pagine, lavorare con pagine annidate e tornare al testo senza perdere il segno.
- Dettagli riunisce date, luoghi, fonti e versioni diverse dello stesso evento. Su telefono e tablet scegli Modifica per cambiare i dati principali.
- La Cronologia indica il campo modificato e raccoglie le azioni in un menu su ogni riga. Le notifiche occupano meno spazio sugli schermi stretti.
- **Gruppi di marcatori.** Chi tiene unita la famiglia e Paciere sono passati a Legame con la famiglia. Clero e Cambio di fede sono passati a Fede e religione. LGBTQ+ e Transgender sono passati a Sessualità e genere.
- Identità, fede, nome ora si chiama Origine, lingua, nome. I marcatori esistenti restano sulle rispettive schede.

### Risolto

- **Telefoni e tablet.** Puoi scorrere fino all’ultimo pulsante nelle schermate di accesso, invito, configurazione e registrazione di un racconto.
- Ruotare un tablet non lascia più i pannelli laterali uno sopra l’altro. Sugli schermi più stretti, aprire Cronologia, Revisione o l’assistente chiude gli altri pannelli.
- Un solo tocco apre la scheda della persona. Far scorrere il dito su un ritratto non fa più comparire i pulsanti di modifica.
- I nomi lunghi non si sovrappongono più alle schede. In orizzontale la scheda scorre tutta insieme, così dopo una ricerca riesci a raggiungere sia il nome sia la sezione selezionata.
- Il visualizzatore foto e la finestra di importazione file si adattano al telefono tenuto in orizzontale. Puoi leggere una didascalia lunga e raggiungere comunque «Chiudi».
- L’assistente non lascia più un secondo spazio sopra il titolo. Aprire una finestra da Altro non lascia più il menu visibile sotto.
- Sugli schermi più piccoli la linea del tempo della mappa lascia spazio alla scheda della persona. Le notifiche non coprono più i controlli della mappa.
- **Editor.** La tastiera del tablet non copre più la riga che stai scrivendo. La barra per il testo selezionato va su una seconda riga, così link, fonti e Annulla restano a portata di mano.
- I titoli di pagina lunghi vanno a capo in modo più naturale. I menu pagina alti scorrono e una pagina rinominata mantiene il nuovo nome nell’elenco.
- **Albero e foto.** Ritratti e linee di collegamento compaiono insieme. Spostarti o fare zoom subito dopo aver aperto un albero grande non lascia più vuoti al posto dei volti.
- Le linee restano visibili quando riduci lo zoom. La griglia punteggiata segue l’albero durante lo zoom, anche in Safari.
- I suggerimenti sulle relazioni restano sullo schermo vicino ai bordi dell’albero. Le date dei marcatori restano unite e il pulsante di chiusura rimane raggiungibile.
- Un ritratto mancante mostra una sagoma. Un errore temporaneo di connessione avvia un nuovo tentativo di caricamento della foto.
- Le foto nelle biografie riservano spazio durante il caricamento così il testo non si sposta. Il visualizzatore foto mantiene fermi i suoi controlli e offre un nuovo tentativo se l’immagine non si carica.
- **Caricamento.** Un download non riuscito mostra un pulsante per riprovare nella finestra interessata. Non provoca più un falso avviso di aggiornamento né una demo vuota.
- Foto, racconti e cronologia distinguono tra caricamento, elenco vuoto e richiesta non riuscita. Un caricamento lento di una foto non mostra più troppo presto un errore di salvataggio.
- I risultati di ricerca indicano il campo corrispondente nella tua lingua. La cronologia di importazione usa «1 persona» per una singola voce.
- **Annulla e Ripeti.** Ctrl+Z o ⌘Z ora annulla una modifica alla volta. Premerlo subito dopo una modifica non salta più a un cambiamento precedente.
- Annulla in una notifica annulla proprio la modifica indicata lì, anche se nel frattempo ne hai fatta un’altra.
- Le modifiche a campi diversi di una scheda hanno passaggi di annullamento separati. Ripeti può ripristinare più modifiche annullate nell’ordine corretto.
- Spostare una scheda e ripristinare le posizioni compaiono nella Cronologia. Annulla ripristina subito le posizioni.
- **Accesso.** Il collegamento di Yandex ID funziona di nuovo quando lo scegli esplicitamente in Il mio account.
- **Aggiornamenti.** Le Impostazioni mostrano come tornare alla versione precedente. Se un aggiornamento non riesce ad avviarsi, il programma di installazione stampa il comando per tornare indietro.
- Le istruzioni di aggiornamento distinguono tra immagini pronte di Railway e build da repository, forniscono un comando PowerShell per Windows e mostrano un solo comando per Docker Compose.
- Il tempo di download non conta più nel timeout di riavvio. Installare una versione più recente di quella annunciata non appare più come un aggiornamento fallito.
- Un avviso di aggiornamento collega alle note di rilascio solo tramite HTTPS.

### Compatibilità

- **API GEDCOM.** `GET /api/v1/gedcom/export` continua a usare 5.5.1 in modo predefinito. Usa `?version=7.0` per richiedere GEDCOM 7.0. Il nome del file ora è `family-5.5.1.ged` o `family-7.0.ged` invece di `family.ged`. L’header `X-Export-Size` indica la dimensione del file in byte.
- **Backup dell’archivio.** I backup creati dalle versioni 0.6.0 fino alla 1.11.0 si ripristinano in 1.12.0. Le versioni 1.10.0 e 1.11.0 possono inoltre aprire un backup creato con 1.12.0.
- **Versioni precedenti.** La versione 1.11.0 non riconosce i 48 nuovi marcatori. Restano salvati, ma in 1.11.0 non è possibile modificare l’elenco dei marcatori su una scheda che ne contiene uno.
