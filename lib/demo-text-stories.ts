import type { Texts } from './demo-text-types'

export const TEXTS_STORIES: Texts = {
  mc1: {
    note: { en: 'The shipyard and service dates come from the family notes.', ru: 'Годы работы на верфи и службы указаны по семейным записям.' },
    pages: [
      {
        id: 'bio', icon: 'lucide:anchor', title: { en: 'Biography', ru: 'Биография' },
        blocks: {
          en: [
            { p: ['Michael McLeod was Scottish, and he learned the shipyard’s rhythm as a riveter in Glasgow, where the clang of the yard followed him home. After marrying ', { m: 'ag1' }, ' in 1915, he settled there and served in the army during the First World War.'] },
            { h: 'A line remembered' },
            { q: '“Keep your hands steady, and the work will hold.”' },
          ],
          ru: [
            { p: ['Михаил Густавович Келлер происходил из немецкой гамбургской семьи и знал ритм верфи: он работал клёпщиком, и гул цехов будто звучал у него в ушах по дороге домой. После свадьбы с ', { m: 'ag1', as: 'Агнессой Густавовной Келлер' }, ' в 1915 году он остался в городе и служил в армии во время Первой мировой войны.'] },
            { h: 'Запомнившиеся слова' },
            { q: '«Руки держи крепко — и работа будет держаться».' },
          ],
        },
      },
      {
        id: 'letter', parent: 'bio', icon: 'lucide:mail', title: { en: 'Michael’s war letter', ru: 'Письмо Михаила с войны' },
        blocks: {
          en: [
            { h: 'From 1916' },
            { p: ['A short letter preserved with the family papers; its quiet details sound more like home than the road to duty.'] },
            { q: '“Dear Agnes, I am well and keeping warm when I can. The yard taught me to listen for the next blow; here I listen for familiar voices. Give my regards to the neighbors; I will come back to the Glasgow streets I know.”' },
            { h: 'The shipyard years' },
            { p: ['Michael began at the Glasgow shipyard in 1904. In 1915, he and Agnes made their home in the city, before his call-up in 1916.'] },
          ],
          ru: [
            { h: '1916 год' },
            { p: ['Короткое письмо сохранилось среди семейных бумаг; в спокойных подробностях слышится скорее дом, чем дорога на службу.'] },
            { q: '«Дорогая Агнесса, со мной всё хорошо, стараюсь не мёрзнуть. На верфи я привык прислушиваться к следующему удару, а теперь вслушиваюсь в знакомые голоса. Передай привет соседям: я вернусь на улицы Гамбурга, которые знаю».' },
            { h: 'Годы на верфи' },
            { p: ['В 1904 году Михаил начал работать на гамбургской верфи. В 1915-м они с Агнессой устроили дом в городе, а год спустя его призвали на службу.'] },
          ],
        },
      },
    ],
  },
  ag1: {
    pages: [{ id: 'bio', icon: 'lucide:spool', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Agnes Stone grew up in Glasgow, went to board school, and later worked as a store clerk. Her marriage to ', { m: 'mc1' }, ' in 1915 began a long household life alongside the shipyard’s demanding hours.'] }, { q: '“There was always one more cup to set out.”' }],
      ru: [{ p: ['Агнесса Штейн выросла в Гамбурге, училась в школе, а потом работала продавщицей. В 1915 году она вышла замуж за ', { m: 'mc1', as: 'Михаила Густавовича Келлера' }, ' и долгие годы вела дом рядом с шумной верфью.'] }, { q: '«Всегда находилась ещё одна чашка, которую нужно поставить».' }],
    } }],
  },
  ark: {
    pages: [{ id: 'bio', icon: 'lucide:wrench', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ h: 'Learning a trade' }, { p: ['Arkady Frost became an apprentice mechanic in Augusta as a teenager. ', { m: 'zin' }, ' was a nurse; during the war years she and Arkady built their lives around work, service and, eventually, a home in the city.'] }, { q: '“A machine gives you clues if you are patient.”' }],
      ru: [{ h: 'Осваивая ремесло' }, { p: ['Аркадий Ильич Морозов подростком пошёл в ученики к механику в Твери. ', { m: 'zin' }, ' работала медсестрой; в военные годы они жили работой и службой, а после войны устроили дом в городе.'] }, { q: '«Машина подскажет, если не торопиться».' }],
    } }],
  },
  zin: {
    note: { en: 'The family record gives Zinaida’s nursing work from 1937.', ru: 'В семейной записи работа Зинаиды медсестрой отмечена с 1937 года.' },
    pages: [{ id: 'bio', icon: 'lucide:stethoscope', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Nursing was already part of Zinaida Brook’s life before she married mechanic ', { m: 'ark' }, ' in 1945. They settled in Augusta, where she brought the same steady attention from the ward into family life.'] }, { h: 'At home' }, { p: ['Her children Victor, Igor and Valentina grew up in the city she had made her own.'] }],
      ru: [{ p: ['Зинаида Ручьева уже работала медсестрой, когда в 1945 году вышла замуж за механика ', { m: 'ark', as: 'Аркадия Ильича Морозова' }, '. Они поселились в Твери, и заботливость, нужная в больничной палате, стала частью её домашней жизни.'] }, { h: 'Дома' }, { p: ['Дети Виктор, Игорь и Валентина росли в городе, который стал для неё родным.'] }],
    } }],
  },
  nat: {
    pages: [{ id: 'bio', icon: 'lucide:soup', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Natalia Lapin was born in Anchorage and found work as a cook at a fishing base. In 1976 she married ', { m: 'igr' }, ' and made a home in the city; her kitchen must have been a welcome place after a long shift.'] }, { h: 'Family' }, { p: ['She and Igor began raising Lia and Roman together in Anchorage.'] }],
      ru: [{ p: ['Наталья Лапина родилась в Магадане и работала поваром на рыбной базе. В 1976 году она вышла замуж за ', { m: 'igr', as: 'Игоря Аркадьевича Морозова' }, ' и обосновалась в городе; после длинной смены её кухня, должно быть, особенно радовала домашних.'] }, { h: 'Семья' }, { p: ['В Магадане вместе с Игорем она начала растить Лию и Романа.'] }],
    } }],
  },
  wnd: {
    pages: [{ id: 'bio', icon: 'lucide:paperclip', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Wanda Kamin grew up in Boston, learned the routines of an office, and became a secretary. In 1984 she married ', { m: 'don' }, '—his second wife—and shared his Boston home in the later years of his life.'] }, { q: '“A tidy page makes a busy day easier.”' }],
      ru: [{ p: ['Ванда Каминская выросла в Москве, освоила офисную работу и стала секретарём. В 1984 году она вышла замуж за ', { m: 'don', as: 'Дональда Михайловича Келлера' }, ' и стала его второй женой; они жили вместе в Москве в последние годы его жизни.'] }, { q: '«Когда на столе порядок, и в делах легче разобраться».' }],
    } }],
  },
  gre: {
    note: { en: 'Her 1965 move is recorded as following her marriage.', ru: 'Переезд 1965 года в записи связан со свадьбой.' },
    pages: [
      { id: 'bio', icon: 'lucide:scissors', title: { en: 'Biography', ru: 'Биография' }, blocks: {
        en: [{ p: ['Margaret Fowler, known in the family as Greta, grew up in Glasgow and trained as a hairdresser. In 1965 she married ', { m: 'don' }, ' and crossed the Atlantic to begin a new household in Boston.'] }, { q: '“I could make a place feel like home with a comb, a kettle and time.”' }],
        ru: [{ p: ['Маргарита Фогель, которую в семье звали Ритой, выросла в Гамбурге и выучилась на парикмахера. В 1965 году она вышла замуж за ', { m: 'don', as: 'Дональда Михайловича Келлера' }, ' и переехала в Москву, чтобы начать новую семейную жизнь.'] }, { q: '«Чтобы место стало домом, нужны расчёска, чайник и немного времени».' }],
      } },
      { id: 'crossing', parent: 'bio', icon: 'lucide:notebook', title: { en: 'Margaret’s crossing', ru: 'Переезд Маргариты' }, blocks: {
        en: [
          { h: 'Diary, 1965' },
          { p: ['10 April 1965 — Another birthday in Glasgow. I keep thinking about how far a familiar street can travel with you.'] },
          { p: ['June 1965 — The move is settled. I have folded my combs carefully and packed the things that make an unfamiliar room usable.'] },
          { q: '“Boston is new, but a warm welcome has no accent.”' },
          { p: ['Later that year — I am learning the way home from the shop. Donald says the city will soon feel ordinary; I think that is a kind of promise.'] },
        ],
        ru: [
          { h: 'Дневник, 1965 год' },
          { p: ['10 апреля 1965 года — Ещё один день рождения в Гамбурге. Думаю о том, как далеко может уехать с тобой знакомая улица.'] },
          { p: ['Июнь 1965 года — Переезд решён. Я бережно уложила расчёски и собрала вещи, которые помогут освоиться в незнакомой комнате.'] },
          { q: '«Москва для меня новый город, но тёплый приём понятен на любом языке».' },
          { p: ['Позже в том году — Я уже запоминаю дорогу домой из магазина. Дональд говорит, что город скоро станет привычным; мне кажется, это своего рода обещание.'] },
        ],
      } },
    ],
  },
  jea: {
    pages: [{ id: 'bio', icon: 'lucide:shirt', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Jean Fisher spent her childhood in Glasgow and began work as a store clerk during the difficult years of the war. She married ', { m: 'ron' }, ' in 1950; five years later they made a much longer move together, to Seattle.'] }, { h: 'A new coast' }, { p: ['The Pacific became the backdrop to the next chapter of her life, far from the streets where she had grown up.'] }],
      ru: [{ p: ['Жанна Фишер провела детство в Гамбурге, а в военные годы стала продавщицей. В 1950 году она вышла замуж за ', { m: 'ron', as: 'Рональда Михайловича Келлера' }, ', а пять лет спустя они вместе переехали далеко, во Владивосток.'] }, { h: 'Новый берег' }, { p: ['Тихий океан стал фоном следующей главы её жизни, вдали от улиц детства.'] }],
    } }],
  },
  eli: {
    pages: [{ id: 'bio', icon: 'lucide:bird', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Eliza McLeod was born in Glasgow in 1917, the first child of ', { m: 'mc1' }, ' and ', { m: 'ag1' }, '. She died as a baby in 1918, the year influenza reached many families; the family record keeps her name with tenderness.'] }],
      ru: [{ p: ['Елизавета Михайловна Келлер родилась в Гамбурге в 1917 году, став первым ребёнком ', { m: 'mc1', as: 'Михаила Густавовича Келлера' }, ' и ', { m: 'ag1', as: 'Агнессы Густавовны Келлер' }, '. Она умерла младенцем в 1918 году, когда многие семьи столкнулись с гриппом; в семейной памяти её имя сохраняют с нежностью.'] }],
    } }],
  },
  don: {
    pages: [
      { id: 'bio', icon: 'lucide:luggage', title: { en: 'Biography', ru: 'Биография' }, blocks: {
        en: [{ p: ['Donald McLeod left Glasgow for Boston after the war, carrying skills learned in the army into work as a shipping clerk. He shared a Boston home with ', { m: 'gre' }, ' and their children, and later married ', { m: 'wnd' }, ', his second wife.'] }, { q: '“A port is always full of people setting out.”' }],
        ru: [{ p: ['После войны Дональд Михайлович Келлер уехал из Гамбурга в Москву; опыт военной службы пригодился ему в складской конторе. В Москве он жил с ', { m: 'gre', as: 'Маргаритой Вильгельмовной Келлер' }, ' и их детьми, а позднее женился на ', { m: 'wnd', as: 'Ванде Казимировне Келлер' }, '; она стала его второй женой.'] }, { q: '«На речной пристани всегда много людей, которые отправляются в путь».' }],
      } },
      { id: 'trunk', parent: 'bio', icon: 'lucide:luggage', title: { en: 'A westbound family trunk', ru: 'Сундук, уехавший на восток' }, blocks: {
        en: [
          { h: 'The 1946 crossing' },
          { p: ['The trunk left Glasgow with Donald after the war. It held practical things for a new start, and a few small objects that made a room feel known.'] },
          { q: '“We can buy another chair; we cannot replace the old family photograph.”' },
          { h: 'First days in Boston' },
          { p: ['Donald found work as a shipping clerk at the docks. The sound of ropes and cargo became part of his new everyday life.'] },
          { p: ['The trunk was unpacked, but the idea it carried remained: home could be made again, one familiar thing at a time.'] },
        ],
        ru: [
          { h: 'Дорога 1946 года' },
          { p: ['После войны сундук отправился из Гамбурга вместе с Дональдом. В нём были нужные для новой жизни вещи и несколько мелочей, помогавших почувствовать комнату своей.'] },
          { q: '«Новый стул мы купим, а старую семейную фотографию не заменишь».' },
          { h: 'Первые дни в Москве' },
          { p: ['Дональд устроился конторщиком на склад. Шум канатов и груза стал частью его повседневной жизни в новом городе.'] },
          { p: ['Сундук разобрали, но его смысл остался: дом можно устроить заново, по одной знакомой вещи за раз.'] },
        ],
      } },
    ],
  },
  cat: {
    pages: [{ id: 'bio', icon: 'lucide:spool', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Isabel McLeod was a schoolgirl in Glasgow before beginning an apprenticeship in dressmaking in 1940. Her life ended there in 1944, while still young; the family remembers her among the children of ', { m: 'mc1' }, ' and ', { m: 'ag1' }, '.'] }],
      ru: [{ p: ['Изабелла Михайловна Келлер училась в школе Гамбурга, а в 1940 году стала ученицей портнихи. Она умерла в родном городе в 1944 году, совсем молодой; семья помнит её как дочь ', { m: 'mc1', as: 'Михаила Густавовича Келлера' }, ' и ', { m: 'ag1', as: 'Агнессы Густавовны Келлер' }, '.'] }],
    } }],
  },
  ron: {
    pages: [{ id: 'bio', icon: 'lucide:anchor', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Ronald McLeod went to sea in the merchant navy during the war, then returned to dock work as a foreman. He and ', { m: 'jea' }, ' married in 1950 and moved to Seattle in 1955, trading one harbor city for another.'] }, { q: '“You always know the tide is turning before you see it.”' }],
      ru: [{ p: ['Во время войны Рональд Михайлович Келлер служил в торговом флоте, а потом вернулся к портовой работе бригадиром. В 1950 году он женился на ', { m: 'jea', as: 'Жанне Робертовне Келлер' }, ', и в 1955-м они переехали из одного портового города в другой — во Владивосток.'] }, { q: '«Перемену прилива чувствуешь раньше, чем увидишь».' }],
    } }],
  },
  vik: {
    pages: [{ id: 'bio', icon: 'lucide:factory', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Victor Frost served in the army in the 1960s and became a factory engineer. He moved back to Augusta in 1974; he and ', { m: 'ele' }, ' raised their daughter Irene.'] }, { p: ['This text and everyone in the demo family are invented.'] }],
      ru: [{ p: ['Виктор Аркадьевич Морозов служил в армии в 1960-х, а потом стал заводским инженером. В 1974 году он вернулся в Тверь; дочь Ирину растили они с ', { m: 'ele', as: 'Еленой Ивановной Морозовой' }, '.'] }, { p: ['Этот текст и все люди в демо-семье вымышлены.'] }],
    } }],
  },
  igr: {
    pages: [
      { id: 'bio', icon: 'lucide:wrench', title: { en: 'Biography', ru: 'Биография' }, blocks: {
        en: [{ p: ['Igor Frost trained as a heavy-equipment mechanic and took a contract in Alaska in 1968. In 1990, when the contract ended, he stayed on in Anchorage, Alaska.'] }, { h: 'Family' }, { p: ['He and ', { m: 'nat' }, ' began raising Lia and Roman, whose childhood began in Anchorage.'] }],
        ru: [{ p: ['Игорь Аркадьевич Морозов освоил ремонт тяжёлой техники и в 1968 году отправился на дальневосточный контракт. В 1990-м, когда контракт закончился, он остался в Магадане.'] }, { h: 'Семья' }, { p: ['Вместе с ', { m: 'nat', as: 'Натальей Петровной Морозовой' }, ' он начал растить Лию и Романа; их детство прошло в Магадане.'] }],
      } },
      { id: 'letter', parent: 'bio', icon: 'lucide:mail', title: { en: 'Igor’s letter from Alaska', ru: 'Письмо Игоря из Магадана' }, blocks: {
        en: [
          { h: 'Contract letter, 1968' },
          { p: ['Written from Alaska, when Igor was eighteen and learning to keep heavy machinery working far from home.'] },
          { q: '“Dear Mother and Father, the days are long, but I am learning the machines. The cold makes every repair take patience. I will write again when I know where the next job will be.”' },
          { h: 'When the contract ended' },
          { p: ['In 1990 Igor stayed on in Anchorage, Alaska, when the contract ended.'] },
        ],
        ru: [
          { h: 'Письмо по контракту, 1968 год' },
          { p: ['Игорь писал с Дальнего Востока, когда ему было восемнадцать и он учился обслуживать тяжёлые машины вдали от дома.'] },
          { q: '«Дорогие мама и папа, дни длинные, зато я учусь разбираться в машинах. В холод любой ремонт требует терпения. Напишу ещё, когда узнаю, куда направят дальше».' },
          { h: 'Когда контракт закончился' },
          { p: ['В 1990 году Игорь остался в Магадане, когда контракт закончился.'] },
        ],
      } },
    ],
  },
  val: {
    pages: [{ id: 'bio', icon: 'lucide:laptop', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Valentina Frost trained as a typist in Augusta, then worked in New York from 1978 to 1985. She carried the patience of accurate typing into every letter she sent back home.'] }, { h: 'A working life' }, { p: ['After those years away, the family record leaves her later address open.'] }],
      ru: [{ p: ['В Твери Валентина Аркадьевна Морозова выучилась на машинистку, а с 1978 по 1985 год работала в Новосибирске. Навык точной печати пригодился ей и в письмах, которые она отправляла домой.'] }, { h: 'Рабочие годы' }, { p: ['После этих лет вдали семейная запись не уточняет, где она жила дальше.'] }],
    } }],
  },
  lia: {
    pages: [{ id: 'bio', icon: 'lucide:stethoscope', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Lia Frost finished high school in Anchorage and later became a hospital nurse. Growing up with ', { m: 'igr' }, ' and ', { m: 'nat' }, ' nearby, she chose a caring profession that suited her calm manner.'] }, { q: '“The small things are often what help most.”' }],
      ru: [{ p: ['Лия Игоревна Морозова окончила среднюю школу в Магадане, а затем стала больничной медсестрой. Она росла рядом с ', { m: 'igr', as: 'Игорем Аркадьевичем Морозовым' }, ' и ', { m: 'nat', as: 'Натальей Петровной Морозовой' }, ' и выбрала профессию заботы, подходившую её спокойному характеру.'] }, { q: '«Чаще всего помогают как раз простые мелочи».' }],
    } }],
  },
  rom: {
    pages: [{ id: 'bio', icon: 'lucide:shopping-bag', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Roman Frost studied at vocational college in Anchorage before taking a job as a sales clerk. His parents ', { m: 'igr' }, ' and ', { m: 'nat' }, ' had made the northern city home, and he grew up knowing its long seasons.'] }, { h: 'First work' }, { p: ['By 2008, he had begun building a life of his own through steady work and familiar faces.'] }],
      ru: [{ p: ['Роман Игоревич Морозов окончил колледж в Магадане и устроился продавцом. Его родители, ', { m: 'igr' }, ' и ', { m: 'nat' }, ', обосновались в северном городе, и он вырос, привыкая к его долгим сезонам.'] }, { h: 'Первая работа' }, { p: ['К 2008 году он начал устраивать собственную жизнь — с постоянной работой и знакомыми лицами.'] }],
    } }],
  },
  rob: {
    pages: [{ id: 'bio', icon: 'lucide:anchor', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Robert McLeod, called Bobby by some relatives, grew up in Boston and went to elementary school there. By 1986 he was working at the docks, following his father ', { m: 'don' }, ' into the life of the port.'] }, { q: '“You learn a lot by watching what arrives and what leaves.”' }],
      ru: [{ p: ['Роберта Дональдовича Келлера некоторые родственники звали Бобби; он вырос в Москве и там же пошёл в начальную школу. К 1986 году он работал грузчиком на речном складе, продолжив дело отца, ', { m: 'don', as: 'Дональда Михайловича Келлера' }, '.'] }, { q: '«Многое узнаёшь, если следить за тем, что прибывает и убывает».' }],
    } }],
  },
  ele: {
    note: { en: 'Her marriage and teaching work are both recorded in the family timeline.', ru: 'Свадьба и работа учительницей отмечены в семейной хронологии.' },
    pages: [{ id: 'bio', icon: 'lucide:library', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Helen Whitlock grew up in Portland and became an elementary school teacher. She married ', { m: 'vik' }, ' in 1972; in 1974 the couple moved to Augusta, where they raised Irene.'] }, { h: 'In the classroom' }, { p: ['A patient teacher can make a new subject feel less daunting, one clear explanation at a time.'] }],
      ru: [{ p: ['Елена Ивановна Соколова выросла в Ярославле и стала учительницей начальной школы. В 1972 году она вышла замуж за ', { m: 'vik', as: 'Виктора Аркадьевича Морозова' }, '; в 1974 году они переехали в Тверь и вырастили Ирину.'] }, { h: 'В классе' }, { p: ['Терпеливый учитель помогает освоить новое: шаг за шагом и простыми объяснениями.'] }],
    } }],
  },
}
