// The demo's words, part C: biographies and notes for 27 people, and two story pages (Tamsin's recipe book, and Mary and Gregory's wedding album).
// Written in the format of lib/demo-data/demo-text-types.ts; names, dates and places follow lib/demo-data/demo-family.ts.
import type { Texts } from './demo-text-types'

export const TEXTS_C: Texts = {
  stp: {
    note: {
      en: 'The parish register spells the surname Bel; the later papers have Bell.',
      ru: 'В метрической книге фамилия записана как Белов; в более поздних бумагах — Белев.',
    },
    pages: [
      {
        id: 'bio', icon: 'lucide:anchor', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Work' },
            { p: ['Stepan learned ship carpentry young on the Maine coast and worked on hulls and keels there. He did his military service in 1879, and in 1883, when he married ', { m: 'aga' }, ', he settled in Concord and took up house carpentry.'] },
            { p: ['His sons ', { m: 'fed' }, ' and ', { m: 'vas' }, ' were born in 1888 and 1890, and he taught both of them to plane a board straight.'] },
            { q: 'A plank that is crooked in the morning will not be straight by night, so measure twice.' },
          ],
          ru: [
            { h: 'Работа' },
            { p: ['Степан Фомич Белов рано освоил судовое плотницкое дело и почти всю жизнь строил корпуса. Срочную службу отбыл в 1879 году, а в 1883-м осел в Вологде; женой его стала ', { m: 'aga' }, '.'] },
            { p: ['Сыновья, ', { m: 'fed' }, ' и ', { m: 'vas' }, ', родились в 1888 и 1890 годах, и отец учил обоих строгать доску ровно.'] },
            { q: 'Доска, что с утра кривая, к вечеру прямее не станет, поэтому меряй дважды.' },
          ],
        },
      },
    ],
  },
  aga: {
    note: {
      en: 'Birth year from the parish register; the maiden name is also written Warde in a later record.',
      ru: 'Год рождения по метрической книге; девичью фамилию записывали как Вард.',
    },
    pages: [
      {
        id: 'bio', icon: 'lucide:spool', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Agatha Ward learned her letters at the district school and then sewed for the families of the street. She married ', { m: 'stp' }, ' in 1883 and kept the house while he framed barns and houses around Concord.'] },
            { p: ['Her younger son, ', { m: 'vas' }, ', was killed in 1916. She rarely spoke of him, but she kept his print-shop papers in a drawer until she died.'] },
          ],
          ru: [
            { p: ['Агафья Ивановна Белова, в девичестве Вард, училась в приходской школе и шила для соседей. В 1883 году её мужем стал ', { m: 'stp' }, ', и она вела дом, пока он работал на верфи.'] },
            { p: ['Младший сын, ', { m: 'vas' }, ', погиб в 1916 году. Она почти не говорила о нём, но до самой смерти хранила в ящике его бумаги из типографии.'] },
          ],
        },
      },
    ],
  },
  tmf: {
    note: {
      en: 'Birth year is assumed from his service record; no parish entry has been found.',
      ru: 'Год рождения предположительный, по записи о службе; метрической записи не найдено.',
    },
    pages: [
      {
        id: 'bio', icon: 'lucide:receipt', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Timothy Ivanov kept the tallies at the grain warehouse and, by all accounts, was never once out by a penny. He married ', { m: 'jul' }, ' in 1885, and their daughter ', { m: 'olg' }, ' was born in 1892.'] },
            { q: 'Count it twice, then once more in front of the man who sold it.' },
          ],
          ru: [
            { p: ['Тимофей Иванович Иванов вёл учёт на зерновом складе и, по общему мнению, ни разу не ошибся ни на копейку. В 1885 году женой его стала ', { m: 'jul' }, ', а в 1892-м родилась дочь, ', { m: 'olg' }, '.'] },
            { q: 'Считай дважды, а потом ещё раз — при продавце.' },
          ],
        },
      },
    ],
  },
  jul: {
    pages: [
      {
        id: 'bio', icon: 'lucide:store', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Julia Krylov was a store clerk in Concord until 1885, when she married ', { m: 'tmf' }, '. She counted change faster than anyone on the street for the rest of her life.'] },
            { p: ['Their daughter, ', { m: 'olg' }, ', remembered her saying: “A sum in your head is only half checked.”'] },
          ],
          ru: [
            { p: ['Юлия Петровна Крылова до 1885 года работала продавщицей в лавке в Вологде. Тогда её мужем стал ', { m: 'tmf' }, ', и до конца жизни она считала сдачу быстрее всех на улице.'] },
            { p: ['Дочь, ', { m: 'olg' }, ', помнила её слова: «Сумму в уме проверишь только наполовину».'] },
          ],
        },
      },
    ],
  },
  hop: {
    pages: [
      {
        id: 'bio', icon: 'lucide:crown', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Work' },
            { p: ['Hope Smith trained as a milliner in Portland and made hats for half the women on her street. She married ', { m: 'and' }, ' in 1912 and stayed in Portland for good.'] },
            { p: ['Her three children were ', { m: 'ksn' }, ', ', { m: 'gri' }, ' and ', { m: 'mrn' }, '. She kept their christening dresses in a trunk, wrapped in tissue paper.'] },
            { img: 'ph04', caption: 'Mary and Gregory marry in Portland, 1948' },
            { q: '“Hats are for weddings and funerals, and a good one serves both.”' },
          ],
          ru: [
            { h: 'Работа' },
            { p: ['Надежда Ивановна Орлова, в девичестве Кузнецова, выучилась на модистку в Ярославле и шила шляпки для половины улицы. В 1912 году её мужем стал ', { m: 'and' }, ', и с тех пор она жила в Ярославле.'] },
            { p: ['Трое её детей: ', { m: 'ksn' }, ', ', { m: 'gri' }, ' и ', { m: 'mrn' }, '. Крестильные платья она хранила в сундуке, завёрнутыми в папиросную бумагу.'] },
            { img: 'ph04', caption: 'Мария и Григорий поженились в Ярославле, 1948' },
            { q: '«Шляпа нужна и на свадьбу, и на похороны, а хорошая годится для обоих.»' },
          ],
        },
      },
    ],
  },
  and: {
    pages: [
      {
        id: 'bio', icon: 'lucide:hammer', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Andrew Harlan was apprenticed to a carpenter at sixteen and was a master by 1920. He married ', { m: 'hop' }, ' in 1912, and they settled in Portland, where he built stairs, window frames and two front doors that are still there.'] },
            { p: ['He died in 1946. His son, ', { m: 'gri' }, ', married two years later.'] },
          ],
          ru: [
            { p: ['Андрей Иванович Орлов в шестнадцать лет пошёл учеником к столяру, а к 1920 году стал мастером. В 1912 году его женой стала ', { m: 'hop' }, ', и они осели в Ярославле; он делал лестницы, оконные рамы и две парадные двери, которые стоят до сих пор.'] },
            { p: ['Он умер в 1946 году. Его сын, ', { m: 'gri' }, ', женился через два года.'] },
          ],
        },
      },
    ],
  },
  olk: {
    pages: [
      {
        id: 'bio', icon: 'lucide:wrench', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Work' },
            { p: ['Oleg Kim began as an apprentice mechanic at eighteen and did two years of army service. In 1980 he became a foreman at a plant in Boston, a job he kept for the rest of his working life.'] },
            { p: ['He married ', { m: 'vrk' }, ' in 1971, and their children were ', { m: 'dmi' }, ', ', { m: 'ksi' }, ' and ', { m: 'bor2' }, '. He died in 2010.'] },
          ],
          ru: [
            { h: 'Работа' },
            { p: ['Олег Петрович Ким в восемнадцать лет стал учеником механика и отслужил два года в армии. В 1980 году он стал мастером на заводе в Москве и работал там до конца трудовой жизни.'] },
            { p: ['В 1971 году его женой стала ', { m: 'vrk' }, '. Дети: ', { m: 'dmi' }, ', ', { m: 'ksi' }, ' и ', { m: 'bor2' }, '. Умер он в 2010 году.'] },
          ],
        },
      },
    ],
  },
  vrk: {
    pages: [
      {
        id: 'bio', icon: 'lucide:flask-conical', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Liubov Kim, née Lee, trained as a laboratory technician in 1972. A year earlier she had married ', { m: 'olk' }, '. She still lives in Boston and labels everything she keeps.'] },
            { q: '“Label everything, even the things you think you will never forget.”' },
          ],
          ru: [
            { p: ['Любовь Ивановна Ким, в девичестве Ли, в 1972 году выучилась на лаборанта. Годом раньше её мужем стал ', { m: 'olk' }, '. Она живёт в Москве и до сих пор подписывает всё, что хранит.'] },
            { q: '«Подписывай всё, даже то, что, как думаешь, никогда не забудешь.»' },
          ],
        },
      },
    ],
  },
  svt: {
    pages: [
      {
        id: 'bio', icon: 'lucide:scissors', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Svetlana, born Lysenko, trained as a hairdresser and worked in Portland from 1972. In 1978 she married ', { m: 'pav' }, ', and their son, ', { m: 'kir' }, ', was born in Portland in 1980.'] },
            { q: '“Everyone wants a change in the spring. Keep the scissors sharp and the chairs full.”' },
          ],
          ru: [
            { p: ['Светлана Андреевна Орлова, в девичестве Лысенко, с 1972 года работала парикмахером в Ярославле. В 1978 году её мужем стал ', { m: 'pav' }, ', а в 1980-м в Ярославле родился сын, ', { m: 'kir' }, '.'] },
            { q: '«Весной все хотят перемен. Держи ножницы острыми, а кресла — полными.»' },
          ],
        },
      },
    ],
  },
  vas: {
    pages: [
      {
        id: 'bio', icon: 'lucide:medal', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'The war' },
            { p: ['Vladimir Bell learned printing as an apprentice at sixteen. He was called up in 1914 and was killed in 1916, at twenty-six. His parents were ', { m: 'stp' }, ' and ', { m: 'aga' }, '.'] },
            { q: '“Tell Mother the bread here is as good as hers, and she is not to be cross about it.”' },
          ],
          ru: [
            { h: 'Война' },
            { p: ['Владимир Степанович Белов в шестнадцать лет пошёл учеником в типографию. В 1914 году его призвали, а в 1916-м он погиб, ему было двадцать шесть. Родители: ', { m: 'stp' }, ' и ', { m: 'aga' }, '.'] },
            { q: '«Скажи маме, что здешний хлеб не хуже маминого, и пусть не обижается.»' },
          ],
        },
      },
    ],
  },
  fed: {
    pages: [
      {
        id: 'bio', icon: 'lucide:tree-pine', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Frederick Bell worked carpentry with his father and then ran the foreman’s shed at the sawmill from 1919. He served in the First World War and came back quieter than he had left, as the family said.'] },
            { p: ['He married ', { m: 'olg' }, ' in 1916, and their three daughters were ', { m: 'ann' }, ', ', { m: 'tam' }, ' and ', { m: 'lyd' }, '.'] },
            { img: 'ph02', caption: 'The Bell family in Concord in the hard Depression years, 1934' },
          ],
          ru: [
            { p: ['Фёдор Степанович Белов работал судовым плотником вместе с отцом, а с 1919 года стал мастером на лесопильном заводе. Служил в Первой мировой войне и вернулся тихим, как говорили в семье.'] },
            { p: ['В 1916 году его женой стала ', { m: 'olg' }, '. Их дочери: ', { m: 'ann' }, ', ', { m: 'tam' }, ' и ', { m: 'lyd' }, '.'] },
            { img: 'ph02', caption: 'Семья Беловых в Вологде после голодных лет, 1934' },
          ],
        },
      },
    ],
  },
  olg: {
    pages: [
      {
        id: 'bio', icon: 'lucide:spool', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Olive Ivanov learned to sew young and took work at the textile mill in 1925, when money was tight. Her mother, ', { m: 'jul' }, ', had taught her to count change as well.'] },
            { p: ['She married ', { m: 'fed' }, ' in 1916 and raised three daughters on his foreman’s pay and her own, and she insisted on the Sunday dinner.'] },
            { img: 'ph03', caption: 'John and Anne marry in Concord, 1945' },
          ],
          ru: [
            { p: ['Ольга Тимофеевна Белова, в девичестве Иванова, рано научилась шить и в 1925 году пошла работать на текстильную фабрику, когда денег не хватало. Мать, ', { m: 'jul' }, ', научила её и считать сдачу.'] },
            { p: ['В 1916 году её мужем стал ', { m: 'fed' }, '. Троих дочерей она растила на его жалованье мастера и на свой заработок, и по воскресеньям настаивала на общем обеде.'] },
            { img: 'ph03', caption: 'Иван и Анна поженились в Вологде, 1945' },
          ],
        },
      },
    ],
  },
  ksn: {
    pages: [
      {
        id: 'bio', icon: 'lucide:shopping-cart', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Pelagia Harlan was the eldest of the three Harlan children, and she clerked in a shop from 1933. She lived with her mother in Portland from 1950 and never married.'] },
            { p: ['Her sister, ', { m: 'mrn' }, ', could talk to anybody, while Pelagia kept the household accounts.'] },
          ],
          ru: [
            { p: ['Пелагея Андреевна Орлова была старшей из трёх детей в семье и с 1933 года работала продавщицей. С 1950 года она жила в Ярославле с матерью и замуж так и не вышла.'] },
            { p: ['Сестра, ', { m: 'mrn' }, ', умела разговорить кого угодно, а Пелагея вела домашние расчёты.'] },
          ],
        },
      },
    ],
  },
  gri: {
    pages: [
      {
        id: 'bio', icon: 'lucide:medal', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Work and the war' },
            { p: ['Gregory left school to work a lathe at sixteen and was called up in 1941. He was overseas until 1945, and he never talked much about the years in between.'] },
            { p: ['After the war he went back to the lathe, and in 1948 he married ', { m: 'mar' }, '. Their son, ', { m: 'pav' }, ', was born in 1950, and in 1953 a daughter, ', { m: 'nin' }, ', joined them by adoption.'] },
            { img: 'ph05', caption: 'Summer vacation at Casco Bay with the Harlan cousins, 1964' },
            { q: '“I came back with my hands still knowing the lathe, and that was the one thing that had not changed.”' },
          ],
          ru: [
            { h: 'Работа и война' },
            { p: ['Григорий Андреевич Орлов бросил школу и в шестнадцать лет встал к токарному станку. В 1941 году его призвали, и до 1945-го он был на фронте; о тех годах он говорил мало.'] },
            { p: ['После войны он снова встал к станку, а в 1948 году его женой стала ', { m: 'mar' }, '. Сын, ', { m: 'pav' }, ', родился в 1950 году, а в 1953-м в семью вошла дочь, ', { m: 'nin' }, ', по усыновлению.'] },
            { img: 'ph05', caption: 'Летний отдых на Волге с родственниками Орловых, 1964' },
            { q: '«Вернулся, а руки ещё помнили станок — единственное, что осталось прежним.»' },
          ],
        },
      },
    ],
  },
  mrn: {
    pages: [
      {
        id: 'bio', icon: 'lucide:phone', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Marina Harlan worked as a telephone operator from 1948, putting through calls for the whole street, and she never forgot a voice. She lived in Portland all her life and never married.'] },
            { p: ['Her mother, ', { m: 'hop' }, ', lived to see her first grandchildren, and on Tuesdays Marina took her to the doctor.'] },
          ],
          ru: [
            { p: ['Марина Андреевна Орлова с 1948 года работала телефонисткой и соединяла звонки для всей улицы; голоса она помнила надолго. Всю жизнь она прожила в Ярославле и замуж не вышла.'] },
            { p: ['Мать, ', { m: 'hop' }, ', дожила до первых внуков, а по вторникам Марина возила её к врачу.'] },
          ],
        },
      },
    ],
  },
  dmi: {
    pages: [
      {
        id: 'bio', icon: 'lucide:zap', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Daniel Kim finished engineering college in 1991 and has worked as an electrical engineer since 1995. He married ', { m: 'iri' }, ' in 1999 and made his home in Boston, where he still lives.'] },
            { p: ['They have two children: ', { m: 'son' }, ', born in 2003, and ', { m: 'tim' }, ', whom they adopted in 2006.'] },
            { img: 'ph09', caption: 'Young cousins gather for a winter vacation, 2020' },
          ],
          ru: [
            { p: ['Дмитрий Олегович Ким окончил инженерный институт в 1991 году и с 1995 года работает инженером-электриком. В 1999 году его женой стала ', { m: 'iri' }, ', и они живут в Москве.'] },
            { p: ['У них двое детей: ', { m: 'son' }, ', родившаяся в 2003 году, и ', { m: 'tim' }, ', которого в 2006-м усыновили.'] },
            { img: 'ph09', caption: 'Молодые родственники на зимних каникулах, 2020' },
          ],
        },
      },
    ],
  },
  ksi: {
    pages: [
      {
        id: 'bio', icon: 'lucide:landmark', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Xenia Kim finished business college in 1996 and started as a bank clerk in 2000. She is the middle of three children, and she still keeps the family’s birthdays in a notebook.'] },
            { p: ['Her older brother, ', { m: 'dmi' }, ', is an engineer, and her younger brother, ', { m: 'bor2' }, ', works in sales.'] },
            { q: '“Numbers do not lie, but they like to be checked twice.”' },
          ],
          ru: [
            { p: ['Ксения Олеговна Ким окончила колледж бизнеса в 1996 году и в 2000-м начала работать банковским служащим. Она средняя из трёх детей и до сих пор ведёт в тетради дни рождения всей семьи.'] },
            { p: ['Старший брат, ', { m: 'dmi' }, ', инженер, а младший, ', { m: 'bor2' }, ', работает в продажах.'] },
            { q: '«Цифры не врут, но любят, чтобы их проверяли дважды.»' },
          ],
        },
      },
    ],
  },
  bor2: {
    pages: [
      {
        id: 'bio', icon: 'lucide:handshake', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Boris Kim did his army service in 2001 and in 2003 became a sales manager. He is the youngest of the three, and his mother, ', { m: 'vrk' }, ', says he calls every Sunday.'] },
          ],
          ru: [
            { p: ['Борис Олегович Ким отслужил в армии в 2001 году, а в 2003-м стал менеджером по продажам. Он младший в семье; мать, ', { m: 'vrk' }, ', говорит, что он звонит каждое воскресенье.'] },
          ],
        },
      },
    ],
  },
  pav: {
    pages: [
      {
        id: 'bio', icon: 'lucide:factory', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['His parents were ', { m: 'gri' }, ' and ', { m: 'mar' }, '. He started at the factory in 1966, served in the army from 1969, and then stayed on in Portland.'] },
            { p: ['He married ', { m: 'svt' }, ' in 1978, and their son, ', { m: 'kir' }, ', was born in 1980.'] },
            { img: 'ph05', caption: 'Summer vacation at Casco Bay with the Harlan cousins, 1964' },
          ],
          ru: [
            { p: ['Его родители: ', { m: 'gri' }, ' и ', { m: 'mar' }, '. В 1966 году Павел начал работать на заводе, с 1969-го служил в армии, а потом остался в Ярославле.'] },
            { p: ['В 1978 году его женой стала ', { m: 'svt' }, '. Сын, ', { m: 'kir' }, ', родился в 1980 году.'] },
            { img: 'ph05', caption: 'Летний отдых на Волге с родственниками Орловых, 1964' },
          ],
        },
      },
    ],
  },
  nin: {
    pages: [
      {
        id: 'bio', icon: 'lucide:flower', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Nina Harlan joined the family by adoption. Her parents were ', { m: 'gri' }, ' and ', { m: 'mar' }, '. She worked in a shop from 1970, and her brother, ', { m: 'pav' }, ', lived in the same town.'] },
            { q: '“Nobody in our house ever said I did not belong here, so I never thought to wonder about it.”' },
            { img: 'ph10', caption: 'The Whitlock cousins reunite in Portland, 1992' },
          ],
          ru: [
            { p: ['Нина Григорьевна Орлова вошла в семью по усыновлению. Её родителями были ', { m: 'gri' }, ' и ', { m: 'mar' }, '. С 1970 года она работала продавщицей, а брат, ', { m: 'pav' }, ', жил в том же городе.'] },
            { q: '«В нашем доме никогда не говорили, что я здесь не на своём месте, и я не задумывалась об этом.»' },
            { img: 'ph10', caption: 'Соколовы собрались в Ярославле, 1992' },
          ],
        },
      },
    ],
  },
  iri: {
    pages: [
      {
        id: 'bio', icon: 'lucide:graduation-cap', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Irene Frost, born in Augusta, studied at a university in Boston. In 1999 she married ', { m: 'dmi' }, ' and made Boston her home.'] },
            { p: ['Her children are ', { m: 'son' }, ' and ', { m: 'tim' }, '. She keeps the family photographs in order, which is more work than it sounds.'] },
            { img: 'ph08', caption: 'Alex and Kate marry in Boston, 2002' },
          ],
          ru: [
            { p: ['Ирина Викторовна Ким, в девичестве Морозова, родилась в Твери и училась в университете в Москве. В 1999 году её мужем стал ', { m: 'dmi' }, ', и Москва стала её домом.'] },
            { p: ['Её дети: ', { m: 'son' }, ' и ', { m: 'tim' }, '. Семейные фотографии она держит в порядке, и это работа посерьёзнее, чем кажется.'] },
            { img: 'ph08', caption: 'Алексей и Екатерина поженились в Москве, 2002' },
          ],
        },
      },
    ],
  },
  kir: {
    pages: [
      {
        id: 'bio', icon: 'lucide:wrench', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Kyle Harlan finished vocational school in 1997 and has worked as a mechanic since 1999. He did his army service in 2000, and he still lives in Portland.'] },
            { p: ['His parents are ', { m: 'pav' }, ' and ', { m: 'svt' }, '.'] },
          ],
          ru: [
            { p: ['Кирилл Павлович Орлов окончил профессиональное училище в 1997 году и с 1999 года работает механиком. В 2000 году он служил в армии, а живёт по-прежнему в Ярославле.'] },
            { p: ['Его родители: ', { m: 'pav' }, ' и ', { m: 'svt' }, '.'] },
          ],
        },
      },
    ],
  },
  son: {
    pages: [
      {
        id: 'bio', icon: 'lucide:backpack', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Sonia Kim finished elementary school in Boston and went on to university, which she completed in 2021. In 2024 she moved to Glasgow to start a master’s degree.'] },
            { p: ['Her parents are ', { m: 'dmi' }, ' and ', { m: 'iri' }, '. Her brother, ', { m: 'tim' }, ', is the most patient person she knows.'] },
          ],
          ru: [
            { p: ['Соня Дмитриевна Ким окончила школу в Москве, а университет — в 2021 году. В 2024-м она переехала в Гамбург, чтобы учиться в магистратуре.'] },
            { p: ['Её родители: ', { m: 'dmi' }, ' и ', { m: 'iri' }, '. Брат, ', { m: 'tim' }, ', — самый терпеливый человек из всех, кого она знает.'] },
          ],
        },
      },
    ],
  },
  tim: {
    note: {
      en: 'Tim was adopted in 2006 by Daniel and Irene Kim.',
      ru: 'В 2006 году Тимура усыновили Дмитрий и Ирина Ким.',
    },
    pages: [
      {
        id: 'bio', icon: 'lucide:library', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Tim Kim was adopted by ', { m: 'dmi' }, ' and ', { m: 'iri' }, ' in 2006, and grew up in Boston. He finished school in 2024 with his high school diploma.'] },
            { p: ['His sister, ', { m: 'son' }, ', is almost three years older.'] },
          ],
          ru: [
            { p: ['Тимур Дмитриевич Ким был усыновлён в 2006 году: его родителями стали ', { m: 'dmi' }, ' и ', { m: 'iri' }, '. Вырос он в Москве, а аттестат о среднем образовании получил в 2024 году.'] },
            { p: ['Сестра, ', { m: 'son' }, ', старше его почти на три года.'] },
          ],
        },
      },
    ],
  },
  mar: {
    pages: [
      {
        id: 'bio', icon: 'lucide:stethoscope', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Mary was born in Salem in 1925. Her father was the carpenter ', { m: 'nik' }, '. From 1942 she worked as a nurse’s aide in a hospital, and in 1948 she married ', { m: 'gri' }, ' and moved to Portland for good.'] },
            { p: ['She wrote most of the family’s letters and lived in Portland until her death in 2004.'] },
            { img: 'ph05', caption: 'Summer vacation at Casco Bay with the Harlan cousins, 1964' },
          ],
          ru: [
            { p: ['Мария родилась в Костроме в 1925 году. Её отец — ', { m: 'nik' }, ', плотник. С 1942 года она работала санитаркой в госпитале, а в 1948-м её мужем стал ', { m: 'gri' }, ', и она переехала в Ярославль насовсем.'] },
            { p: ['Большую часть семейных писем написала она сама, и жила в Ярославле до самой смерти в 2004 году.'] },
            { img: 'ph05', caption: 'Летний отдых на Волге с родственниками Орловых, 1964' },
          ],
        },
      },
      {
        id: 'album', icon: 'lucide:camera', title: { en: 'Mary and Gregory’s wedding album', ru: 'Свадебный альбом Марии и Григория' }, blocks: {
          en: [
            { h: 'The photograph' },
            { p: ['The wedding album has only one photograph left from that day, taken on the steps in Portland in 1948. ', { m: 'gri' }, ' stands in his one good suit, and Mary holds her flowers low, the way her mother taught her.'] },
            { img: 'ph04', caption: 'Mary and Gregory marry in Portland, 1948' },
            { q: '“Wait, the rain has stopped. Take it now, before the sky changes its mind.”' },
            { h: 'The first years' },
            { p: ['Gregory went back to the lathe in the spring, and Mary went on with her hospital shifts. On Sundays they ate at his mother’s table, where ', { m: 'hop' }, ' cut the pie herself.'] },
            { p: ['Their son, ', { m: 'pav' }, ', was born in 1950. A few years later another daughter joined the family: ', { m: 'nin' }, ', who came to them by adoption.'] },
            { p: ['This text and everyone in the demo family are invented.'] },
          ],
          ru: [
            { h: 'Фотография' },
            { p: ['В свадебном альбоме от того дня осталась одна фотография, снятая на ступенях в Ярославле в 1948 году. ', { m: 'gri' }, ' стоит в единственном хорошем костюме, а Мария держит цветы низко, как учила её мать.'] },
            { img: 'ph04', caption: 'Мария и Григорий поженились в Ярославле, 1948' },
            { q: '«Подождите, дождь перестал. Снимайте сейчас, пока небо не передумало.»' },
            { h: 'Первые годы' },
            { p: ['Григорий весной вернулся к токарному станку, а Мария продолжала дежурить в госпитале. По воскресеньям обедали у Орловых: свекровь, ', { m: 'hop' }, ', резала пирог сама.'] },
            { p: ['Сын, ', { m: 'pav' }, ', родился в 1950 году. Через несколько лет в доме появилась ещё одна дочь: ', { m: 'nin' }, ', вошедшая в семью по усыновлению.'] },
            { p: ['Этот текст и все люди в демо-семье вымышлены.'] },
          ],
        },
      },
    ],
  },
  tam: {
    pages: [
      {
        id: 'bio', icon: 'lucide:calculator', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Childhood' },
            { p: ['Tamsin was the middle of three Bell daughters. She was a small girl when her youngest sister, ', { m: 'lyd' }, ', died in the hard winter of 1932, after a short illness.'] },
            { img: 'ph02', caption: 'The Bell family in Concord in the hard Depression years, 1934' },
            { p: ['She trained as a bookkeeper in 1945, never married, and lived in Concord all her life.'] },
            { p: ['Her sister, ', { m: 'ann' }, ', married in 1945, and Tamsin kept the list of guests at the wedding.'] },
            { q: '“Write it in ink, and the sums will not argue with you.”' },
          ],
          ru: [
            { h: 'Детство' },
            { p: ['Тамара Фёдоровна Белова была средней из трёх дочерей. Совсем маленькой она была, когда в голодном 1932 году умерла её младшая сестра, ', { m: 'lyd' }, '.'] },
            { img: 'ph02', caption: 'Семья Беловых в Вологде после голодных лет, 1934' },
            { p: ['В 1945 году она выучилась на бухгалтера, замуж так и не вышла и всю жизнь прожила в Вологде.'] },
            { p: ['Сестра, ', { m: 'ann' }, ', вышла замуж в 1945 году, и список гостей на свадьбе вела Тамара.'] },
            { q: '«Пиши чернилами, и цифры не станут с тобой спорить.»' },
          ],
        },
      },
      {
        id: 'recipes', icon: 'lucide:notebook', title: { en: 'Tamsin’s recipe book', ru: 'Книга рецептов Тамары' }, blocks: {
          en: [
            { h: 'Ginger cookies' },
            { p: ['Two cups of flour, a cup of butter, a spoonful of molasses and ginger to taste. Roll the dough thin and bake until the edges go brown. The first tray is for the children and the second for the guests, as ', { m: 'olg' }, ' always said.'] },
            { h: 'Blackberry jam' },
            { p: ['Equal weights of blackberries and sugar, boiled hard for twenty minutes. Put a little on a cold saucer; if it wrinkles when you push it, it is set.'] },
            { q: '“Write down what you cook, or it all goes with you.”' },
            { h: 'Cabbage pie for Sundays' },
            { p: ['Shred the cabbage and fry it with an onion until soft, mix in two chopped eggs and bake in a pie shell for forty minutes. It is better the next day, so I always make two. ', { m: 'ann' }, ' ate a slice standing at the stove and never once said it was good.'] },
            { img: 'ph03', caption: 'John and Anne marry in Concord, 1945' },
          ],
          ru: [
            { h: 'Имбирное печенье' },
            { p: ['Две чашки муки, чашка масла, ложка патоки и имбирь по вкусу. Раскатать тесто тонко и печь, пока края не потемнеют. Первый противень — детям, второй — гостям, как всегда говорила ', { m: 'olg' }, '.'] },
            { h: 'Варенье из ежевики' },
            { p: ['Ягоды и сахар поровну, кипятить на сильном огне двадцать минут. Капните на холодное блюдце: если капля морщится под пальцем, варенье готово.'] },
            { q: '«Записывай, что готовишь, иначе всё это уйдёт вместе с тобой.»' },
            { h: 'Капустный пирог к воскресенью' },
            { p: ['Нашинкуйте капусту и обжарьте с луком до мягкости, добавьте два порубленных яйца и запеките в тесте сорок минут. На следующий день он вкуснее, поэтому я всегда пеку два. ', { m: 'ann' }, ' ела кусок стоя у плиты и ни разу не сказала, что вкусно.'] },
            { img: 'ph03', caption: 'Свадьба Анны и Ивана в Вологде, 1945' },
          ],
        },
      },
    ],
  },
  lyd: {
    note: {
      en: 'The parish register gives the date of death but not the cause.',
      ru: 'Метрическая книга даёт дату смерти, но не причину.',
    },
    pages: [
      {
        id: 'bio', icon: 'lucide:flame', title: { en: 'A short life', ru: 'Короткая жизнь' }, blocks: {
          en: [
            { p: ['Lydia Bell was born in Concord in March 1930 and died in February 1932, in the hard winter of the Depression, when she was not yet two. The family spoke only of an illness.'] },
            { p: ['Her sisters, ', { m: 'ann' }, ' and ', { m: 'tam' }, ', remembered only that she liked the blue cup.'] },
          ],
          ru: [
            { p: ['Лидия Фёдоровна Белова родилась в Вологде в марте 1930 года и умерла в феврале 1932-го, в голодные годы, не дожив до двух лет.'] },
            { p: ['Её сёстры, ', { m: 'ann' }, ' и ', { m: 'tam' }, ', помнили только, что она любила синюю чашку.'] },
          ],
        },
      },
    ],
  },
}
