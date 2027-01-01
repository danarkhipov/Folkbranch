# Folkbranch 1.13.0 · 2027-01-01

Un archivio di famiglia più bello e più sicuro.

### Copie giornaliere su un disco a tua scelta

- **Sette date verificate.** Il server copia tutto l’archivio, foto comprese, su un disco o una condivisione montata una volta al giorno. Controlla ogni copia prima di conservarla e tiene le ultime sette. Puoi ripristinare qualsiasi data dalla schermata di configurazione iniziale o dalle Impostazioni.
- **Le foto occupano spazio una volta sola.** Una foto che non è cambiata viene salvata una sola volta per tutte e sette le date, su qualsiasi disco, compresi FAT32 ed exFAT, dove i file grandi vengono divisi in parti.
- **Una password, se vuoi.** Attiva «Cifra con password» e un disco rubato sarà illeggibile. Una password dimenticata non si può recuperare.

### Un albero da modellare e stampare

- Negli alberi grandi le persone restano visibili quando si ingrandisce e si riduce la vista. Il passaggio alla mappa libera la memoria delle schede nascoste.
- **Scegli l’aspetto dell’albero** e usa le nuove impostazioni per stampare e salvare le immagini.
- **La salute della famiglia nel genogramma.** I marcatori di salute hanno un gruppo tutto loro: 15 comuni e altri 49 che si trovano con la ricerca in qualsiasi lingua. I lettori non li vedono mai. Un file GEDCOM li lascia fuori, a meno che un editor non attivi «Includi i dati sanitari».

### Schermate più ordinate

I ritratti nell’elenco Relazioni sono di nuovo rotondi. Il promemoria sulla copia completa non compare più sopra i menu e le finestre né accanto a un altro avviso, e gli avvisi lunghi mostrano cinque righe prima di essere tagliati. Le scelte come insieme, separati, divorziati e vedovo o vedova, e le schede della Legenda, restano su una riga e scorrono quando non ci stanno. Le didascalie delle foto vanno a capo invece di essere tagliate e nessuna parola viene sillabata. I menu delle impostazioni e delle schede, i riquadri di utilizzo, le etichette in Dettagli e l’elenco delle persone in una foto mostrano nomi ed etichette per intero in ogni lingua. I pulsanti che sembrano link sono sottolineati solo quando ci passi sopra con il puntatore.

I suggerimenti del genogramma appaiono accanto alla persona interessata. Gli alberi di grandi dimensioni si possono salvare in PDF in formato A3 con sfondo puntinato.

### Aggiornamento

- Esegui di nuovo il programma di installazione oppure lancia `docker compose pull && docker compose up -d` nella tua cartella Compose esistente. Mantieni lo stesso volume dei dati.
- Per un servizio Railway basato sull’immagine pronta, usa il pulsante di aggiornamento dell’immagine nelle impostazioni del servizio. Se Railway o Render compila dal tuo repository, aggiorna prima la tua copia.
- Puoi aggiornare direttamente dalle versioni comprese tra la 0.1.0 e la 1.12.0.
- Le copie giornaliere sono disattivate finché il proprietario non le configura. Imposta `FOLKBRANCH_BACKUP_ROOT` su una cartella di un disco montato, poi scegli Impostazioni → Dati e backup → Copia completa giornaliera. Con Docker, monta una cartella separata su `/backups`. Su Railway serve un secondo volume persistente. Vedi [Self-hosting](docs/SELF_HOSTING.md#backups).
- I file GEDCOM ora lasciano fuori i marcatori di salute. Attiva «Includi i dati sanitari» nella finestra di esportazione per includerli di nuovo.
- Copia l’intera cartella dei dati (database e foto) prima di aggiornare.
- Per tornare alla 1.12.0, installala sugli stessi dati. Resta tutto. La versione 1.12.0 non conosce i 48 nuovi marcatori di salute: li conserva, ma non può modificare l’elenco dei marcatori di una scheda che ne contiene uno, quindi rimuovili prima se pensi di tornare indietro. Ignora l’aspetto dell’albero e la pianificazione delle copie giornaliere, e non può ripristinare le copie giornaliere. Vedi Compatibilità.

### Sicurezza

- **Le persone in vita restano nascoste.** Un agente AI non può più segnare una persona come non in vita quando la scheda non ha un decesso e la nascita risale a meno di 110 anni fa, cosa che avrebbe mostrato ai lettori il nome e l’anno di nascita.
- **Anche con l’accesso degli agenti i marcatori di salute restano privati.** I dati dell’albero che riceve un token escludono i marcatori di salute, sensibili e riservati agli editor, come già facevano gli strumenti dell’agente.
- Le richieste di accesso, di condivisione e di link alle storie con un corpo di dimensione sconosciuta o molto grande vengono rifiutate prima di essere lette.

### Aggiunto

- **Copia completa giornaliera** su un disco o una condivisione che monti, con sette date verificate, archiviazione condivisa per i file invariati, file divisi in parti da 1 GiB per FAT32, una password facoltativa e un promemoria nell’app finché non esiste una copia. Vedi [Self-hosting](docs/SELF_HOSTING.md#backups).
- **Ripristino da una copia giornaliera.** Scegli la cartella con la data sul tuo computer e una data. Vengono caricati solo i file di cui quella data ha bisogno. Non serve alcun segreto del vecchio server, solo la password se ne hai impostata una.
- **Marcatori di salute nel genogramma.** Un gruppo Salute con 15 marcatori comuni e altri 49 tramite la ricerca, che coprono cuore e vasi sanguigni, polmoni, ossa e articolazioni, immunità e allergie, mente e sviluppo, e abitudini. La ricerca capisce i nomi in tutte e dieci le lingue dell’app.
- **Includi i dati sanitari** nella finestra di esportazione GEDCOM. È disattivato per impostazione predefinita.

### Modificato

- L’aspetto dell’albero e le nuove impostazioni di stampa e immagine sono attivi per tutti.
- La scheda Genogramma elenca i marcatori per gruppo.

### Risolto

- **Le foto non vengono più eliminate all’avvio** quando il database è vuoto o più vecchio dei file delle foto accanto a esso, per esempio dopo aver rimesso un `family.db` più vecchio. I file a cui nessun record punta vengono spostati in `media-orphans` nella cartella dei dati; l’app non li elimina mai e tornano a posto da soli quando si usa un database che li conosce.
- I ritratti nell’elenco Relazioni sono di nuovo rotondi.
- Gli avvisi non coprono più menu e finestre. Un avviso lungo mostra cinque righe.
- Le parole non vengono più tagliate né sillabate nelle didascalie delle foto, nei menu, nei riquadri di utilizzo, nelle etichette in Dettagli e nell’elenco delle persone in una foto. Un nome lungo termina con i puntini di sospensione dove la colonna è stretta, e il nome completo compare nel titolo.
- Le righe di scelta e le schede della Legenda restano su una riga.
- Su un telefono, l’indicatore «sta modificando» sta alla fine della riga delle pagine invece che sopra il suo ultimo pulsante.
- L’anello di focus da tastiera sulla barra degli strumenti dell’albero resta dentro la barra.
- I link che sembrano pulsanti sono sottolineati solo sotto il puntatore.
- I pannelli laterali non sono più trasparenti. I passaggi della configurazione rispondono a un clic, e la pagina «non trovato» assomiglia alle altre pagine di link.
- «Nascondi ai lettori» ora dice chi riguarda: solo gli editor vedono la persona, mentre chi ha un link di sola visualizzazione no.

### Compatibilità

- Prima di aggiungere la tabella `assistant_chats` per le conversazioni con l’assistente, Folkbranch copia il database in `backups/before-migration`. Prima di aggiornare, salva a parte l’intera cartella dei dati, comprese le foto.
- **Versioni precedenti.** La 1.12.0 apre una cartella dei dati usata dalla 1.13.0 e continua a funzionare. Non riconosce i 48 nuovi marcatori di salute: restano salvati (la sua cronologia li elenca come «?»), ma in 1.12.0 non è possibile modificare l’elenco dei marcatori di una scheda che ne contiene uno. Rimuovili prima in 1.13.0 se vuoi tornare indietro. L’aspetto dell’albero scelto in 1.13.0 resta salvato e viene ignorato dalla 1.12.0. Le copie complete programmate si fermano, e il loro file di impostazioni `full-backup.json` resta intatto nella cartella dei dati.
- **Copie dell’archivio.** Una copia scaricata dalle Impostazioni in 1.13.0 si ripristina in 1.12.0, e le copie fatte dalla 0.6.0 alla 1.12.0 si ripristinano in 1.13.0. Le cartelle della copia completa giornaliera possono essere ripristinate solo dalla 1.13.0 in poi.
- **GEDCOM.** La stessa famiglia ora viene esportata per impostazione predefinita senza marcatori di salute; prima la 1.12.0 li includeva.
- **Foto.** La 1.12.0 e le versioni precedenti, all’avvio, eliminano i file delle foto di cui il database non ha traccia (per esempio dopo aver rimesso un `family.db` più vecchio). La 1.13.0 li mette da parte.
