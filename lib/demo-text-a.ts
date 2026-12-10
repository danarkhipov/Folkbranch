// The demo's words, part A. Each person's text is written in both languages.
import type { Texts } from './demo-text-types'

export const TEXTS_A: Texts = {
  bas: {
    note: { en: 'Family recollection; no parish entry has been copied.', ru: 'Семейное предание; запись из метрической книги не переписана.' },
    pages: [{ id: 'bio', icon: 'lucide:trees', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ h: 'A patient hand' }, { p: ['Basil Whitlock learned coopering in Salem as a young man, shaping staves until they held together without a leak. After his 1882 marriage to ', { m: 'ana' }, ', he made a settled home there and kept the militia years behind him.'] }, { q: 'A good barrel asks for patience at every stave.' }],
      ru: [{ h: 'Терпеливые руки' }, { p: ['В молодости Василий Кузьмич Соколов учился бондарному делу в Костроме: подгонял клёпки так, чтобы бочка не текла. После свадьбы в 1882 году с ', { m: 'ana', as: 'Анастасией Ивановной Соколовой' }, ' он обосновался здесь и больше не вспоминал об ополчении как о главном деле жизни.'] }, { q: 'Хорошая бочка требует терпения с каждой клёпкой.' }],
    } }],
  },
  ana: {
    note: { en: 'The family gives 1862 as her birth year.', ru: 'Семья указывает год рождения — 1862.' },
    pages: [{ id: 'bio', icon: 'lucide:spool', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Anastasia Whitlock earned her living as a dressmaker in Salem before marriage. In 1882 she joined ', { m: 'bas' }, ' in the Whitlock household, where sewing remained both work and a way to care for the family.'] }, { q: 'There is always one more hem to finish.' }],
      ru: [{ p: ['До замужества Анастасия Ивановна Соколова зарабатывала шитьём в Костроме. В 1882 году она вошла в дом ', { m: 'bas' }, ', и игла осталась для неё и работой, и способом заботиться о близких.'] }, { q: 'Всегда найдётся ещё один подол, который надо подшить.' }],
    } }],
  },
  gav: {
    note: { en: 'The service dates come from family notes.', ru: 'Сведения о службе взяты из семейных записей.' },
    pages: [{ id: 'bio', icon: 'lucide:armchair', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Gabriel Lowell trained as a furniture maker in Salem and spent two years in military service. He and ', { m: 'xen' }, ' married in 1883; their children remembered a father who could judge a chair by its creak.'] }, { q: 'If it wobbles, start again at the joint.' }],
      ru: [{ p: ['Гавриил Фомич Лебедев учился столярному делу в Костроме и два года отслужил по призыву. В 1883 году он женился на ', { m: 'xen', as: 'Евгении Павловне Лебедевой' }, '; дети запомнили отца, который определял по скрипу, крепко ли сделан стул.'] }, { q: 'Если качается — начинай заново с соединения.' }],
    } }],
  },
  xen: {
    note: { en: 'District-school dates are preserved in a family copybook.', ru: 'Даты учёбы и работы сохранились в семейной тетради.' },
    pages: [{ id: 'bio', icon: 'lucide:library', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ h: 'Lessons' }, { p: ['Eugenia Lowell went to district school in Salem and later returned to its classroom as a teacher. After marrying ', { m: 'gav' }, ', she raised four children while keeping lessons orderly and the household lively.'] }, { q: 'A clear line is kinder than a raised voice.' }],
      ru: [{ h: 'Уроки' }, { p: ['Евгения Павловна Лебедева училась в приходской школе Костромы, а потом сама стала там учительницей. Выйдя замуж за ', { m: 'gav', as: 'Гавриила Фомича Лебедева' }, ', она растила четверых детей и старалась, чтобы на уроках был порядок, а дома — оживление.'] }, { q: 'Ясное объяснение лучше повышенного голоса.' }],
    } }],
  },
  pnk: {
    note: { en: 'A mill record gives his occupation, not the name of the mill.', ru: 'В записи указана профессия, но не название мельницы.' },
    pages: [{ id: 'bio', icon: 'lucide:cog', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['George Pankov knew the mill machinery in Salem by sound and worked as its mechanic from 1908. He married ', { m: 'sof' }, ' in 1914; the following year brought military service and a long absence from home.'] }, { q: 'A machine tells you what it needs, if you listen.' }],
      ru: [{ p: ['Георгий Петрович Панков с 1908 года работал механиком на мельнице в Костроме и узнавал неисправность по звуку. В 1914 году он женился на ', { m: 'sof', as: 'Софье Васильевне Панковой' }, ', а год спустя ушёл на военную службу и надолго оставил дом.'] }, { q: 'Машина сама подсказывает, что ей нужно, если прислушаться.' }],
    } }],
  },
  vsl: {
    note: { en: 'The railway post is listed without a station name.', ru: 'Станция в записи о службе не названа.' },
    pages: [{ id: 'bio', icon: 'lucide:train-front', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Vsevolod Gorin began as a railway clerk in Salem, keeping timetables and small accounts in order. Army service took him away in 1919; after his return, he and ', { m: 'marf' }, ' built a family life there.'] }, { q: 'The timetable is a promise to someone waiting.' }],
      ru: [{ p: ['Всеволод Иванович Горин начинал служащим на станции в Костроме: следил за расписанием и записями. В 1919 году его призвали в Красную армию; вернувшись, он устроил семейную жизнь вместе с ', { m: 'marf', as: 'Марфой Гавриловной Гориной' }, '.'] }, { q: 'Расписание — это обещание тому, кто ждёт.' }],
    } }],
  },
  vlf: {
    note: { en: 'The family gives 1902 as her birth year.', ru: 'Семья указывает год рождения — 1902.' },
    pages: [{ id: 'bio', icon: 'lucide:spool', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Vlada Lowell worked as a seamstress in Salem and married ', { m: 'yak' }, ' in 1921. Her life ended in 1940, when Larissa was still a child; the family remembers Vlada through the careful clothes she made and kept mended.'] }],
      ru: [{ p: ['Влада Ивановна Лебедева работала швеёй в Костроме и в 1921 году вышла замуж за ', { m: 'yak', as: 'Якова Гавриловича Лебедева' }, '. Она умерла в 1940 году, когда Лариса была ещё ребёнком; о ней в семье помнят по аккуратно сшитой и заштопанной одежде.'] }],
    } }],
  },
  zoy: {
    note: { en: 'Zoe was born Fomin; the house story follows the family home, not a deed record.', ru: 'Зоя родилась в семье Фоминых; история дома — семейное предание, а не выписка из владения.' },
    pages: [
      { id: 'bio', icon: 'lucide:house', title: { en: 'Biography', ru: 'Биография' }, blocks: {
        en: [{ p: ['Zoe Lowell was born in Portland to the Fomin family and made her own home there. She married ', { m: 'yak' }, ' in 1944, taking on his daughter Larissa from his first marriage and raising Victoria in a house that always seemed to need one more repair.'] }, { p: ['This text and everyone in the demo family are invented.'] }],
        ru: [{ p: ['Зоя Ивановна родилась в Ярославле в семье Фоминых и там же устроила свой дом. В 1944 году она вышла замуж за ', { m: 'yak', as: 'Якова Гавриловича Лебедева' }, ', приняла его дочь от первого брака и растила Викторию в доме, где всегда оставалась ещё одна работа.'] }, { p: ['Этот текст и все люди в демо-семье вымышлены.'] }],
      } },
      { id: 'house', parent: 'bio', icon: 'lucide:hammer', title: { en: 'The house and its repairs', ru: 'Дом и его ремонт' }, blocks: {
        en: [{ h: 'Before the move' }, { p: ['The house in Portland belonged to the family years before Zoe married James. She was born a Fomin, and when she joined him in 1944 the home already held the habits of his first household.'] }, { h: 'A growing family' }, { p: ['James and Zoe raised Victoria there; Larissa, James’s daughter with Vlada, remained part of the same family story. In 1937 James had moved from Salem to Portland, and each season left a new small task: a sticking door, a patched stair, a roof checked after rain.'] }, { q: 'Keep the sound boards; replace only the cracked ones.' }, { h: 'Later hands' }, { p: ['Their daughter Victoria grew up in the Portland house, carrying its measured, practical care into the next generation.'] }],
        ru: [{ h: 'До переезда' }, { p: ['Дом в Ярославле стал семейным задолго до брака Зои с Яковом. Она родилась Фоминой, а в 1944 году вошла в дом, где уже жили привычки его первой семьи.'] }, { h: 'Большая семья' }, { p: ['Яков и Зоя растили там Викторию; Лариса, дочь Якова и Влады, оставалась частью общей семейной истории. В 1937 году Яков перебрался из Костромы в Ярославль, и каждый сезон приносил небольшое дело: заедающую дверь, ступеньку для починки, крышу, которую надо осмотреть после дождя.'] }, { q: 'Крепкие доски оставь, меняй только треснувшие.' }, { h: 'Следующие руки' }, { p: ['Виктория выросла в ярославском доме и переняла его спокойную, практичную заботу о быте.'] }],
      } },
    ],
  },
  ilia: {
    note: { en: 'The family record gives no detail about the cause of death.', ru: 'Семейная запись не сообщает причину смерти.' },
    pages: [{ id: 'bio', icon: 'lucide:trees', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Elijah Whitlock learned coopering in Salem and was called up for service in 1904. He died in 1919, aged thirty-five; his short working life is recalled without adding a cause the family never recorded.'] }],
      ru: [{ p: ['Илья Васильевич Соколов учился бондарному делу в Костроме, а в 1904 году был призван на службу. Он умер в 1919 году, в тридцать пять лет; семейное предание хранит память о нём и не называет причину смерти, которой в записях нет.'] }],
    } }],
  },
  vera: {
    note: { en: 'The move is dated to the year she began teaching in Portland.', ru: 'Переезд датирован годом, когда она начала преподавать в Ярославле.' },
    pages: [{ id: 'bio', icon: 'lucide:library', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ h: 'A schoolroom of her own' }, { p: ['Vera Whitlock trained as a teacher in Salem and moved to Portland in 1908 for a district-school post. She was among the family at ', { m: 'nik' }, ' and Barbara’s wedding five years later, still carrying the quiet confidence of a classroom.'] }, { img: 'ph01', caption: 'At Nicholas and Barbara’s wedding, 1913' }],
      ru: [{ h: 'Свой класс' }, { p: ['Вера Васильевна Соколова получила учительскую подготовку в Костроме и в 1908 году переехала работать в приходскую школу Ярославля. Через пять лет она была среди родных на свадьбе ', { m: 'nik', as: 'Николая Васильевича Соколова' }, ' и Варвары и держалась там так же спокойно и уверенно, как в классе.'] }, { img: 'ph01', caption: 'На свадьбе Николая и Варвары, 1913' }],
    } }],
  },
  nik: {
    note: { en: 'The 1913 photograph lists Nicholas among those present.', ru: 'В списке участников снимка 1913 года указан Николай.' },
    pages: [
      { id: 'bio', icon: 'lucide:hammer', title: { en: 'Biography', ru: 'Биография' }, blocks: {
        en: [{ p: ['Nicholas Whitlock learned joinery with a carpenters’ crew in Ipswich, near Salem, and settled in Salem after marrying ', { m: 'var' }, ' in 1913. War service took him away in 1915; later he made his home in Portland, where his children knew the smell of fresh shavings.'] }, { img: 'ph01', caption: 'Nicholas at his wedding in Salem, 1913' }],
        ru: [{ p: ['Николай Васильевич Соколов работал плотником в артели в Нерехте, недалеко от Костромы, а после свадьбы с ', { m: 'var', as: 'Варварой Гавриловной Соколовой' }, ' в 1913 году остался в Костроме. В 1915 году его призвали на войну; позднее он жил в Ярославле, где дети помнили запах свежей стружки.'] }, { img: 'ph01', caption: 'Николай на собственной свадьбе, 1913' }],
      } },
      { id: 'carpenter', parent: 'bio', icon: 'lucide:hammer', title: { en: 'Nicholas the carpenter', ru: 'Николай-плотник' }, blocks: {
        en: [{ h: 'The crew' }, { p: ['In 1912 Nicholas worked with a joiners’ crew in Ipswich. He learned to fit doors and frames so they would still swing after a damp season, then carried that care back toward Salem.'] }, { h: 'A wedding year' }, { p: ['The photograph from 1913 places Nicholas beside ', { m: 'var' }, ' on their wedding day, with his parents and sister Vera nearby. The record names him among those pictured, so the small celebration is one of the few moments the archive can show directly.'] }, { img: 'ph01', caption: 'Nicholas and Barbara marry in Salem, 1913' }, { h: 'Work and home' }, { p: ['After wartime service, Nicholas eventually settled in Portland. Joinery stayed his measure of a good day: a door that closed cleanly and a bench that held firm.'] }],
        ru: [{ h: 'Артель' }, { p: ['В 1912 году Николай работал в плотничьей артели в Нерехте. Он учился подгонять двери и рамы так, чтобы они не заедали после сырого сезона, а потом возвращал этот навык в Кострому.'] }, { h: 'Год свадьбы' }, { p: ['На снимке 1913 года Николай рядом с ', { m: 'var', as: 'Варварой Гавриловной Соколовой' }, ' в день их свадьбы; неподалёку его родители и сестра Вера. В описании снимка он назван по имени, поэтому этот семейный день — один из редких моментов, которые архив может показать.'] }, { img: 'ph01', caption: 'Свадьба Николая и Варвары в Костроме, 1913' }, { h: 'Работа и дом' }, { p: ['После службы в годы войны Николай со временем поселился в Ярославле. Мерой хорошего дня для него оставалось столярное дело: дверь закрывается ровно, верстак стоит крепко.'] }],
      } },
    ],
  },
  sof: {
    note: { en: 'The school and workshop are named in family notes.', ru: 'Школа и мастерская названы в семейных записях.' },
    pages: [{ id: 'bio', icon: 'lucide:spool', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Sophia Whitlock studied at the girls’ school in Salem before joining a sewing workshop. In 1914 she married the mill mechanic, ', { m: 'pnk' }, ', and made a quiet craft of noticing when a sleeve needed mending.'] }, { q: 'A neat seam should not announce itself.' }],
      ru: [{ p: ['Софья Васильевна Соколова училась в женской школе Костромы, а потом работала в швейной мастерской. В 1914 году она вышла замуж за мельничного механика ', { m: 'pnk', as: 'Георгия Петровича Панкова' }, ' и умела заметить, когда пора подшить рукав.'] }, { q: 'Хороший шов не должен бросаться в глаза.' }],
    } }],
  },
  lev: {
    note: { en: 'The family notes his work and 1917 service, but give no further detail.', ru: 'Семейные записи называют его работу и службу в 1917 году, без подробностей.' },
    pages: [{ id: 'bio', icon: 'lucide:cog', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Leo Whitlock drove a horse cart around Salem, carrying goods through streets he knew by their turns and slopes. In 1917 he joined the National Guard; later family notes are spare, but remember a man who could find his way in any weather.'] }],
      ru: [{ p: ['Лев Васильевич Соколов возил грузы на лошади по Костроме, зная улицы по поворотам и подъёмам. В 1917 году он вступил в Красную гвардию; дальнейшие семейные записи скупы, но родные помнили, что он находил дорогу в любую погоду.'] }],
    } }],
  },
  var: {
    note: { en: 'Her birth year is approximate.', ru: 'Год её рождения приблизительный.' },
    pages: [{ id: 'bio', icon: 'lucide:spool', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Barbara Lowell grew up in Salem, learned sewing, and married ', { m: 'nik' }, ' in 1913. In 1932 she moved with him to Portland, carrying the practical habits she had learned in her parents’ busy household.'] }, { img: 'ph01', caption: 'Barbara with Nicholas at their Salem wedding, 1913' }],
      ru: [{ p: ['Варвара Гавриловна Лебедева выросла в Костроме, выучилась шить и в 1913 году вышла замуж за ', { m: 'nik', as: 'Николая Васильевича Соколова' }, '. В 1932 году она вместе с ним переехала в Ярославль, взяв с собой привычку к хозяйственному порядку из родительского дома.'] }, { img: 'ph01', caption: 'Варвара с Николаем на свадьбе в Костроме, 1913' }],
    } }],
  },
  yak: {
    note: { en: 'The move to Portland is recorded in 1937.', ru: 'Переезд в Ярославль отмечен в 1937 году.' },
    pages: [{ id: 'bio', icon: 'lucide:wrench', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['James Lowell started as a mechanic’s apprentice in Salem and served in the army in 1919. He moved to Portland in 1937; after Vlada’s death he married ', { m: 'zoy' }, ' in 1944, making a new household for his children.'] }, { q: 'Repair what can be repaired; keep the rest useful.' }],
      ru: [{ p: ['Яков Гаврилович Лебедев начал учеником механика в Костроме и служил в годы Гражданской войны. В 1937 году он переехал в Ярославль; овдовев в 1940 году, в 1944-м женился на ', { m: 'zoy', as: 'Зое Ивановне Лебедевой' }, ' и устроил новый общий дом для детей.'] }, { q: 'Что можно починить — чини; остальному найди дело.' }],
    } }],
  },
  marf: {
    note: { en: 'The family dates her marriage to 1925.', ru: 'Семья относит её свадьбу к 1925 году.' },
    pages: [{ id: 'bio', icon: 'lucide:mail', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Martha Lowell worked at the Salem telegraph office, where messages arrived in clipped lines and had to be copied exactly. She married ', { m: 'vsl' }, ' in 1925 and kept the same orderly hand in the family accounts.'] }, { q: 'Write the name first; then the message can travel.' }],
      ru: [{ p: ['Марфа Гавриловна Лебедева работала телеграфисткой в Костроме: сообщения приходили короткими строками, и переписывать их следовало точно. В 1925 году она вышла замуж за ', { m: 'vsl', as: 'Всеволода Ивановича Горина' }, ' и тем же аккуратным почерком вела семейные записи.'] }, { q: 'Сначала напиши имя — тогда сообщение найдёт дорогу.' }],
    } }],
  },
  kst: {
    note: { en: 'The family record ends in 1929 and offers no account of his death.', ru: 'Семейная запись обрывается в 1929 году и не объясняет его смерть.' },
    pages: [{ id: 'bio', icon: 'lucide:hammer', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Nikita Lowell finished town school in Salem and became a carpenter’s apprentice in 1922. He died in 1929, aged twenty-five; the family keeps his name beside the trade he had only begun to learn.'] }],
      ru: [{ p: ['Никита Гаврилович Лебедев окончил городскую школу в Костроме и в 1922 году стал учеником столяра. Он умер в 1929 году, в двадцать пять лет; в семейной памяти его имя осталось рядом с ремеслом, которому он только начинал учиться.'] }],
    } }],
  },
  har: {
    note: { en: 'The service record says he was killed in 1942; no further detail is given.', ru: 'В записи сказано, что он погиб в 1942 году; подробностей нет.' },
    pages: [{ id: 'bio', icon: 'lucide:bolt', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Henry Whitlock trained as a factory fitter in Salem and was called up in 1941. He was killed the following year, aged twenty-eight; the family remembers his brief life with care and leaves the missing details unfilled.'] }],
      ru: [{ p: ['Генрих Николаевич Соколов выучился на слесаря и работал на заводе в Костроме. В 1941 году его призвали, а год спустя он погиб, ему было двадцать восемь лет; родные бережно помнят его короткую жизнь и не заполняют пробелы догадками.'] }],
    } }],
  },
  lar: {
    note: { en: 'She was the daughter of James Lowell and his first wife, Vlada.', ru: 'Она была дочерью Якова Лебедева и его первой жены Влады.' },
    pages: [{ id: 'bio', icon: 'lucide:factory', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Larissa Lowell grew up in Portland and worked as a clerk at the aircraft plant from 1944. Her father ', { m: 'yak' }, ' later married Zoe; Larissa remained the daughter of his first household and Victoria’s half-sister.'] }, { q: 'Keep the figures straight and the pencils sharp.' }],
      ru: [{ p: ['Лариса Яковлевна Лебедева выросла в Ярославле и с 1944 года работала служащей на авиазаводе. Позднее её отец ', { m: 'yak' }, ' женился на Зое; Лариса оставалась дочерью его первой семьи и единокровной сестрой Виктории.'] }, { q: 'Пусть цифры будут точными, а карандаши острыми.' }],
    } }],
  },
  vic: {
    note: { en: 'Her date of birth is recorded to the day.', ru: 'Дата её рождения записана с точностью до дня.' },
    pages: [{ id: 'bio', icon: 'lucide:house', title: { en: 'Biography', ru: 'Биография' }, blocks: {
      en: [{ p: ['Victoria Lowell was born in Portland in 1946, the daughter of ', { m: 'yak' }, ' and Zoe. She grew up alongside her older half-sister Larissa in a house whose repairs were part of ordinary family life.'] }],
      ru: [{ p: ['Виктория Яковлевна Лебедева родилась в Ярославле в 1946 году, в семье ', { m: 'yak', as: 'Якова Гавриловича Лебедева' }, ' и Зои. Она росла рядом со старшей единокровной сестрой Ларисой, а починка дома была обычной частью семейной жизни.'] }],
    } }],
  },
}
