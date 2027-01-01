// The demo's words, part b. Each person's text is written in both languages, in the format of lib/demo-data/demo-text-types.ts.
import type { Texts } from './demo-text-types'

export const TEXTS_B: Texts = {
  ser: {
    pages: [
      {
        id: 'bio', icon: 'lucide:anchor', title: { en: 'Stephen Whitlock: ships and home', ru: 'Сергей Соколов: корабли и дом' }, blocks: {
          en: [
            { h: 'Childhood' },
            { p: ['Stephen was born in Portland on 3 September 1946. His father, ', { m: 'iva' }, ', was an engineer at the shipyard, and his mother, ', { m: 'ann' }, ', taught the little ones at the local elementary school.'] },
            { q: 'Every summer we went to the coast, and my father taught me to set a sail.' },
            { p: ['His sister, ', { m: 'ele' }, ', was born in 1950. In the winters he sat with his father over drawings at the kitchen table, and in summer the whole family was on the water.'] },
            { h: 'On the Pacific coast' },
            { p: ['At eighteen he was called up for naval service in the Far East. In 1968 he became an engineer at a shipyard on the Pacific coast, in Seattle, and those three years, from 1968 to 1971, he later called his real school: cold mornings, welding, and ships that had to be right.'] },
            { p: ['In the spring of 1969 he came home on leave, and in Portland ', { m: 'lud' }, ' became his wife. In the autumn he went back to the yard, and the letters they wrote to each other that year are still in the family box.'] },
            { q: 'Ships are honest. If a weld is wrong, the sea tells you.' },
            { h: 'Home again' },
            { p: ['He came back to Portland in 1971 and took a post in the drawing office of the yard. He drew hulls for other men to build, and he was proud of every one that floated on the first launch.'] },
            { img: 'ph06', caption: 'Outside the house in Portland, 1978' },
            { p: ['In 1978 the house in Portland was home to ', { m: 'lud' }, ' and their son, ', { m: 'ale' }, '. The twins, ', { m: 'kon' }, ' and ', { m: 'dar' }, ', had been born in 1976.'] },
            { p: [{ m: 'lud' }, ' died in November 1980. For a long time afterwards the house was quiet, and he cooked for the three children himself.'] },
            { h: 'Bangor and after' },
            { p: ['In 1982 he married ', { m: 'gal' }, ', and moved to Bangor. Their son, ', { m: 'mak' }, ', was born there in 1985. He kept close to his older children too: ', { m: 'ale' }, ', ', { m: 'kon' }, ' and ', { m: 'dar' }, ' often came to visit.'] },
            { img: 'ph10', caption: 'The cousins gather in Portland, 1992' },
            { p: ['He died in Portland in 2019. In a box in the hall the family found his drawings of ships, and on the back of each one, in pencil, was a date.'] },
            { p: ['This text and everyone in the demo family are invented.'] },
          ],
          ru: [
            { h: 'Детство' },
            { p: ['Родился в Ярославле 3 сентября 1946 года. Отец, ', { m: 'iva' }, ', был инженером на судостроительном заводе, а мать, ', { m: 'ann' }, ', учила детей в начальной школе.'] },
            { q: 'Каждое лето мы уезжали на Волгу, и отец учил меня ставить парус.' },
            { p: ['Сестра, ', { m: 'ele' }, ', родилась в 1950 году. Зимой он сидел с отцом над чертежами за кухонным столом, а летом вся семья была на воде.'] },
            { h: 'На Тихоокеанском побережье' },
            { p: ['В восемнадцать лет его призвали на службу во флот на Дальнем Востоке. В 1968 году он стал инженером на верфи на Тихоокеанском побережье, во Владивостоке. Эти три года, с 1968 по 1971-й, он потом называл своей настоящей школой: холодные утра, сварка и корабли, которые должны были держаться на воде.'] },
            { p: ['Весной 1969 года он приехал домой в отпуск, и в Ярославле его женой стала ', { m: 'lud' }, '. Осенью он вернулся на верфь, а письма, которыми они обменялись в тот год, до сих пор лежат в семейной коробке.'] },
            { q: 'Корабли честные. Если шов неправильный, море тебе скажет.' },
            { h: 'Снова дома' },
            { p: ['В 1971 году он вернулся в Ярославль и получил место в конструкторском бюро верфи. Он чертил корпуса, которые строили другие, и гордился каждым, который держался на воде при первом спуске.'] },
            { img: 'ph06', caption: 'У дома в Ярославле, 1978' },
            { p: ['В 1978 году в доме в Ярославле жили ', { m: 'lud' }, ' и их сын, ', { m: 'ale' }, '. Близнецы, ', { m: 'kon' }, ' и ', { m: 'dar' }, ', родились в 1976 году.'] },
            { p: [{ m: 'lud' }, ' умерла в ноябре 1980 года. Долгое время в доме было тихо, и ему самому приходилось готовить обеды для троих детей.'] },
            { h: 'Рыбинск и после' },
            { p: ['В 1982 году он женился на ', { m: 'gal', as: 'Галине Павловне Соколовой' }, ' и переехал в Рыбинск. Сын, ', { m: 'mak' }, ', родился там в 1985 году. Со старшими детьми он тоже держал связь: ', { m: 'ale' }, ', ', { m: 'kon' }, ' и ', { m: 'dar' }, ' часто приезжали в гости.'] },
            { img: 'ph10', caption: 'Двоюродные братья и сёстры собрались в Ярославле, 1992' },
            { p: ['Умер в Ярославле в 2019 году. В коробке в прихожей семья нашла его чертежи кораблей, и на обороте каждого карандашом была написана дата.'] },
            { p: ['Этот текст и все люди в демо-семье вымышлены.'] },
          ],
        },
      },
    ],
  },
  iva: {
    note: {
      en: 'The naval reserve card of 1939 gives his birth year as 1917; the parish book says 1918.',
      ru: 'В карточке резерва 1939 года год рождения записан как 1917; в метрической книге — 1918.',
    },
    pages: [
      {
        id: 'bio', icon: 'lucide:anchor', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Shipyard' },
            { p: ['John was born in Salem in 1918, the son of ', { m: 'nik' }, ' and ', { m: 'var' }, '. In 1936 he went to study naval architecture in Cambridge, and he drew hulls at night to pay for his lodgings.'] },
            { p: ['He joined the naval reserve in 1939 and became a shipyard engineer in Portland in 1941. In 1945 he married ', { m: 'ann' }, ' in Concord.'] },
            { q: 'Every ship is a promise that the water will hold. We keep the promise with bolts and patience.' },
            { p: ['They had a son, ', { m: 'ser' }, ', and a daughter, ', { m: 'ele' }, '. He worked at the yard until he retired, and he died in Portland in 1985.'] },
          ],
          ru: [
            { h: 'Верфь' },
            { p: ['Родился в Костроме в 1918 году. Родители — ', { m: 'nik' }, ' и ', { m: 'var' }, '. В 1936 году он поехал учиться кораблестроению в Санкт-Петербург и по ночам чертил корпуса, чтобы платить за жильё.'] },
            { p: ['В 1939 году он записался в военно-морской резерв, а в 1941-м стал инженером на верфи в Ярославле. В 1945 году его женой стала ', { m: 'ann' }, ', и они поженились в Вологде.'] },
            { q: 'Каждый корабль — это обещание, что вода его удержит. Мы держим обещание болтами и терпением.' },
            { p: ['У них родились сын, ', { m: 'ser' }, ', и дочь, ', { m: 'ele' }, '. Он работал на верфи, пока не вышел на пенсию, и умер в Ярославле в 1985 году.'] },
          ],
        },
      },
      {
        id: 'notebook', parent: 'bio', icon: 'lucide:notebook', title: { en: "John's shipyard notebook", ru: 'Записная книжка Ивана с верфи' }, blocks: {
          en: [
            { h: 'Cambridge, 1936' },
            { p: ['October. Lines of a hull on squared paper: the sheer, the bilge, the curve that makes a boat turn. The professor says the curve is the ship. I think he is right, but I keep the other curve for myself.'] },
            { h: 'Portland, 1941' },
            { p: ['March. The yard has taken on new men, and I am now in charge of the drawing office. Forty drawings on the wall, and each one hides a mistake that I must find before the steel is cut.'] },
            { h: 'Casco Bay, 1964' },
            { img: 'ph05', caption: 'Summer vacation at Casco Bay with the Harlan cousins, 1964' },
            { p: ['July. We took the children out to Casco Bay, and I drew the little boat that carried us along the shore. It is the best drawing I have made, and I have never shown it at the yard.'] },
          ],
          ru: [
            { h: 'Санкт-Петербург, 1936' },
            { p: ['Октябрь. Линии корпуса на клетчатой бумаге: шпангоут, скула, кривая, из-за которой лодка поворачивает. Профессор говорит, что кривая и есть корабль. Думаю, он прав, но свою кривую я оставлю себе.'] },
            { h: 'Ярославль, 1941' },
            { p: ['Март. На верфь взяли новых людей, и теперь я отвечаю за чертёжное бюро. Сорок чертежей на стене, и в каждом прячется ошибка, которую нужно найти до того, как разрежут сталь.'] },
            { h: 'Волга, 1964' },
            { img: 'ph05', caption: 'Летний отдых на Волге с родственниками Орловых, 1964' },
            { p: ['Июль. Мы повезли детей на Волгу, и я нарисовал маленькую лодку, которая везла нас вдоль берега. Это лучший мой чертёж, и на верфи я его никому не показывал.'] },
          ],
        },
      },
    ],
  },

  ann: {
    note: {
      en: 'The 1934 school register spells her name Bel, not Bell.',
      ru: 'В школьной книге 1934 года её фамилия записана как Бель.',
    },
    pages: [
      {
        id: 'bio', icon: 'lucide:apple', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Teaching' },
            { p: ['Anne was born in Concord in 1921, the daughter of ', { m: 'fed' }, ' and ', { m: 'olg' }, '. She trained as a teacher in Portland in 1939.'] },
            { img: 'ph02', caption: 'The Bell family in Concord in the hard Depression years, 1934' },
            { p: ['In 1942 the war sent her inland to Concord, and in 1945 she married ', { m: 'iva' }, ' there. From 1946 she taught at an elementary school in Portland.'] },
            { q: 'Write it down before you forget it. That is the whole of teaching.' },
            { p: ['Her children, ', { m: 'ser' }, ' and ', { m: 'ele' }, ', were in her own classes for a while, which she said was the hardest lesson of all. She died in Portland in 1999.'] },
          ],
          ru: [
            { h: 'Учительский труд' },
            { p: ['Родилась в Вологде в 1921 году. Родители — ', { m: 'fed' }, ' и ', { m: 'olg' }, '. В 1939 году училась на учительницу в Ярославле.'] },
            { img: 'ph02', caption: 'Семья Беловых в Вологде после голодных лет, 1934' },
            { p: ['В 1942 году война отправила её вглубь страны, в Вологду. В 1945 году её мужем стал ', { m: 'iva' }, ', и они поженились там же. С 1946 года она преподавала в начальной школе в Ярославле.'] },
            { q: 'Запиши, пока не забыла. В этом и весь смысл учительства.' },
            { p: ['Дети, ', { m: 'ser' }, ' и ', { m: 'ele' }, ', какое-то время учились в её классе, и она говорила, что это самый трудный урок в её жизни. Умерла в Ярославле в 1999 году.'] },
          ],
        },
      },
      {
        id: 'notebook', parent: 'bio', icon: 'lucide:notebook', title: { en: "Anne's wartime notebook", ru: 'Записная книжка Анны об эвакуации' }, blocks: {
          en: [
            { h: '1942, Concord' },
            { p: ['March. With the war on and the coast dark at night, I left Portland on the early train with one suitcase and the school register under my arm, bound for Concord. Mother has a cold house, a good stove and a long table, and she had already found me a room.'] },
            { q: 'Miss Bell, will my father read this letter too?' },
            { h: '1945, Concord' },
            { p: [{ m: 'iva' }, ' came up from Portland, and we were married in the church on the hill. My mother, ', { m: 'olg' }, ', and my sister, ', { m: 'tam' }, ', sat in the front pew. ', { m: 'tam' }, ' cried and said it was only the wind.'] },
            { img: 'ph03', caption: 'John and Anne marry in Concord, 1945' },
            { h: '1946, Portland' },
            { p: ['October. Back in Portland, with ', { m: 'ser' }, ', who sleeps like a sailor, and a class of twenty-six six-year-olds. The principal does not like chalk on the floor.'] },
          ],
          ru: [
            { h: '1942, Вологда' },
            { p: ['Март. Приказ об эвакуации пришёл в понедельник, и я уехала из Ярославля ранним поездом с одним чемоданом и школьным журналом под мышкой. У мамы в доме холодно, зато есть хорошая печь и длинный стол, и она уже нашла мне комнату.'] },
            { q: 'Анна Фёдоровна, а папа тоже прочитает это письмо?' },
            { h: '1945, Вологда' },
            { p: [{ m: 'iva' }, ' приехал из Ярославля, и мы поженились в церкви на холме. Мама, ', { m: 'olg' }, ', и сестра, ', { m: 'tam' }, ', сидели на первой скамье. ', { m: 'tam' }, ' плакала и говорила, что это просто ветер.'] },
            { img: 'ph03', caption: 'Иван и Анна поженились в Вологде, 1945' },
            { h: '1946, Ярославль' },
            { p: ['Октябрь. Снова в Ярославле, и сын, ', { m: 'ser' }, ', спит как моряк. В классе двадцать шесть шестилеток, а директор не любит мел на полу.'] },
          ],
        },
      },
    ],
  },

  pet: {
    note: {
      en: 'The last letter is kept in the family box; its envelope has no postmark.',
      ru: 'Последнее письмо хранится в семейной коробке; на конверте нет почтового штемпеля.',
    },
    pages: [
      {
        id: 'bio', icon: 'lucide:medal', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Peter was born in Salem in 1922, the third of four children of ', { m: 'nik' }, ' and ', { m: 'var' }, '.'] },
            { p: ['He was apprenticed to an electrician in 1938 and liked wires, lamps and the small motors that ran on them.'] },
            { p: ['His brother, ', { m: 'iva' }, ', went to the shipyard in Portland, and his sister, ', { m: 'mar' }, ', married in 1948.'] },
          ],
          ru: [
            { p: ['Родился в Костроме в 1922 году, третьим из четырёх детей. Отец, ', { m: 'nik' }, ', и мать, ', { m: 'var' }, ', растили их в доме на Волжском откосе.'] },
            { p: ['В 1938 году он начал учиться на электрика и полюбил провода, лампы и маленькие моторы, которые от них работали.'] },
            { p: ['Брат, ', { m: 'iva' }, ', ушёл на верфь в Ярославле, а сестра, ', { m: 'mar' }, ', вышла замуж в 1948 году.'] },
          ],
        },
      },
      {
        id: 'war', parent: 'bio', icon: 'lucide:flame', title: { en: "Peter's last letters", ru: 'Последние письма Петра' }, blocks: {
          en: [
            { h: 'The war' },
            { p: ['Went overseas in 1941. His last letter home is dated spring 1943.'] },
            { p: ['He wrote whenever the post allowed, on thin paper folded small. His mother, ', { m: 'var' }, ', read every letter aloud at the kitchen table in Salem, and the neighbors came to listen.'] },
          ],
          ru: [
            { h: 'Война' },
            { p: ['Ушёл на фронт в 1941 году. Последнее письмо домой датировано весной 1943.'] },
            { p: ['Писал, когда позволяла почта, на тонкой бумаге, сложенной вчетверо. Мать, ', { m: 'var' }, ', читала каждое письмо вслух за кухонным столом в Костроме, и соседи приходили послушать.'] },
          ],
        },
      },
      {
        id: 'letters', parent: 'war', icon: 'lucide:mail', title: { en: 'Letters', ru: 'Письма' }, blocks: {
          en: [
            { p: ['Each letter began with the same words, and the family kept them in a shoebox under the bed.'] },
            { q: 'Mother, all is well here, do not worry.' },
            { p: ['The last letter came in the spring of 1943. It was only a few lines about the weather and a promise to write again soon.'] },
            { q: 'Tell me everything about home, even the small things. I like to know that they still bake bread there.' },
            { p: ['The family did not hear from him again after that letter.'] },
          ],
          ru: [
            { p: ['Каждое письмо начиналось одинаково, и семья хранила их в коробке из-под обуви под кроватью.'] },
            { q: 'Мама, у нас всё хорошо, не волнуйся.' },
            { p: ['Последнее письмо пришло весной 1943 года. Это были несколько строк о погоде и обещание написать снова скоро.'] },
            { q: 'Расскажи мне обо всём дома, даже о мелочах. Мне важно знать, что там по-прежнему пекут хлеб.' },
            { p: ['После этого письма семья больше ничего о нём не слышала.'] },
          ],
        },
      },
    ],
  },

  mik: {
    pages: [
      {
        id: 'bio', icon: 'lucide:key', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Work' },
            { p: ['Matthew was born in Salem in 1928. His parents were ', { m: 'vsl' }, ' and ', { m: 'marf' }, '. In 1945 he began as an apprentice to a locksmith, and he loved the small exact work: springs, keys and the click of a good lock.'] },
            { p: ['From 1947 to 1949 he served in the army. Afterwards he went back to the workshop in Salem and stayed there until his death in 1985, opening doors that other people had given up on.'] },
          ],
          ru: [
            { h: 'Работа' },
            { p: ['Родился в Костроме в 1928 году. Родители — ', { m: 'vsl' }, ' и ', { m: 'marf' }, '. В 1945 году он начал учеником слесаря и полюбил мелкую точную работу: пружины, ключи и щелчок хорошего замка.'] },
            { p: ['С 1947 по 1949 год служил в армии. Потом вернулся в мастерскую в Костроме и работал там до самой смерти в 1985 году, открывая двери, от которых другие уже отказались.'] },
          ],
        },
      },
    ],
  },

  gal: {
    pages: [
      {
        id: 'bio', icon: 'lucide:spool', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Work' },
            { p: ['Grace worked at the textile mill in Bangor from 1968, first at the looms and later at the cutting tables, where she was known for her quick hands.'] },
            { p: ['In 1982 she married ', { m: 'ser' }, ' in Bangor. Their son, ', { m: 'mak' }, ', was born there in 1985.'] },
            { q: 'A family is what you make at the table, not what is written in the book.' },
            { p: ['The older children of Stephen’s first marriage were ', { m: 'ale' }, ', ', { m: 'kon' }, ' and ', { m: 'dar' }, '. There was always a place for them at her table, and she still lives in Bangor.'] },
          ],
          ru: [
            { h: 'Работа' },
            { p: ['С 1968 года Галина работала на текстильной фабрике в Рыбинске: сначала у станков, потом за раскройным столом, где её знали по быстрым рукам.'] },
            { p: ['В 1982 году она вышла замуж за ', { m: 'ser', as: 'Сергея Ивановича Соколова' }, ' в Рыбинске. Сын, ', { m: 'mak' }, ', родился там в 1985 году.'] },
            { q: 'Семья — это то, что складывается за столом, а не то, что записано в книге.' },
            { p: ['Старшие дети мужа от первого брака — ', { m: 'ale' }, ', ', { m: 'kon' }, ' и ', { m: 'dar' }, '. Для них всегда находилось место за её столом, и до сих пор она живёт в Рыбинске.'] },
          ],
        },
      },
    ],
  },

  lud: {
    pages: [
      {
        id: 'bio', icon: 'lucide:library', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'The library' },
            { p: ['Lucy was born in Portland in 1948. From 1966 she worked as a library assistant, stamping the cards and finding the right book for everyone who came to the desk.'] },
            { p: ['In 1969 she married ', { m: 'ser' }, ' in Portland, and they made their home there. Their son, ', { m: 'ale' }, ', was born in 1972, and the twins, ', { m: 'kon' }, ' and ', { m: 'dar' }, ', in 1976.'] },
            { img: 'ph06', caption: 'Outside the family house in Portland, 1978' },
            { q: 'Every book is a door. Go in, and then tell me where you went.' },
            { p: ['She died in Portland in November 1980, when the twins were four. For a while the library kept a shelf of her favorite books, and her card stayed in the drawer for years.'] },
          ],
          ru: [
            { h: 'Библиотека' },
            { p: ['Родилась в Ярославле в 1948 году. С 1966 года работала библиотекарем: выписывала карточки и находила нужную книгу для каждого, кто подходил к стойке.'] },
            { p: ['В 1969 году её мужем стал ', { m: 'ser' }, ', и они обосновались в Ярославле. Сын, ', { m: 'ale' }, ', родился в 1972 году, а близнецы, ', { m: 'kon' }, ' и ', { m: 'dar' }, ', родились в 1976-м.'] },
            { img: 'ph06', caption: 'У семейного дома в Ярославле, 1978' },
            { q: 'Каждая книга — это дверь. Войди, а потом расскажи, куда ты попал.' },
            { p: ['Она умерла в Ярославле в ноябре 1980 года, когда близнецам было четыре. Какое-то время библиотека держала полку с её любимыми книгами, а её карточка ещё долго лежала в ящике.'] },
          ],
        },
      },
    ],
  },

  gle: {
    pages: [
      {
        id: 'bio', icon: 'lucide:wrench', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Work' },
            { p: ['Gleb was born in Boston in August 1970 and finished school there in 1987. He did his army service from 1989, and he remembered it mainly for the cold and for the friends.'] },
            { p: ['He qualified as an engineer in 1993 and spent the next years on building sites and with the machines that ran them.'] },
            { q: 'A good engine is quiet. You only notice it when it stops.' },
            { p: ['In 1994 he married ', { m: 'eka' }, ' in Boston. The marriage ended in divorce in 1998.'] },
          ],
          ru: [
            { h: 'Работа' },
            { p: ['Глеб родился в Москве в августе 1970 года и окончил там школу в 1987 году. С 1989 года служил в армии и запомнил её больше всего по холоду и друзьям.'] },
            { p: ['В 1993 году он получил диплом инженера и несколько лет работал на стройках и с механизмами, которые на них работали.'] },
            { q: 'Хороший мотор тихий. Замечаешь его, только когда он останавливается.' },
            { p: ['В 1994 году его женой стала ', { m: 'eka' }, ', и они поженились в Москве. Брак закончился разводом в 1998 году.'] },
          ],
        },
      },
    ],
  },

  kon: {
    pages: [
      {
        id: 'bio', icon: 'lucide:package', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Growing up' },
            { p: ['Konstantin was born in Portland on 14 March 1976, with his twin sister, ', { m: 'dar' }, '. His mother, ', { m: 'lud' }, ', died when he was four, and he grew up with his father, ', { m: 'ser' }, ', and his older brother, ', { m: 'ale' }, '.'] },
            { p: ['He attended technical college in 1994, and from 1998 he worked as a warehouse clerk, where he knew every shelf by its number and every delivery by its date.'] },
            { q: 'A warehouse is a library of things. Everything has a place and a number.' },
          ],
          ru: [
            { h: 'Взросление' },
            { p: ['Константин родился в Ярославле 14 марта 1976 года. Вместе с ним родилась сестра-двойняшка, ', { m: 'dar' }, '. Мать, ', { m: 'lud' }, ', умерла, когда ему было четыре года. Отец, ', { m: 'ser' }, ', и старший брат, ', { m: 'ale' }, ', растили его дома.'] },
            { p: ['В 1994 году он учился в техникуме, а с 1998 года работал кладовщиком: знал каждую полку по номеру, а каждую поставку по дате.'] },
            { q: 'Склад — это библиотека вещей. У всего есть место и номер.' },
          ],
        },
      },
    ],
  },

  dar: {
    pages: [
      {
        id: 'bio', icon: 'lucide:pill', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Pharmacy' },
            { p: ['Dana was born in Portland on 14 March 1976. Her twin brother, ', { m: 'kon' }, ', was born the same day.'] },
            { p: ['After the teachers’ college in 1994 she spent some years deciding what to do. In 1999 she took a job as a pharmacy assistant, where she learned to explain a prescription in plain words.'] },
            { q: 'A patient is never just a prescription. Listen first.' },
          ],
          ru: [
            { h: 'Аптека' },
            { p: ['Дарья родилась в Ярославле 14 марта 1976 года. Дома её звали Дашей. Брат-двойняшка, ', { m: 'kon' }, ', появился на свет в тот же день.'] },
            { p: ['После педагогического колледжа в 1994 году она несколько лет не могла решить, чем заниматься. В 1999 году она устроилась помощницей фармацевта и научилась объяснять рецепт простыми словами.'] },
            { q: 'Пациент — это не просто рецепт. Сначала выслушай.' },
          ],
        },
      },
    ],
  },

  mak: {
    pages: [
      {
        id: 'bio', icon: 'lucide:zap', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Work' },
            { p: ['Max was born in Bangor in October 1985, the son of ', { m: 'ser' }, ' and ', { m: 'gal' }, '. He started elementary school there in 1992 and went on to a vocational college in 2003.'] },
            { p: ['In 2005 he qualified as an electrician. The trade runs in the family: his great-uncle, ', { m: 'pet' }, ', had been an apprentice electrician in Salem before the war.'] },
          ],
          ru: [
            { h: 'Работа' },
            { p: ['Максим родился в Рыбинске в октябре 1985 года. Родители — ', { m: 'ser' }, ' и ', { m: 'gal' }, '. В 1992 году он пошёл в начальную школу, а в 2003-м поступил в колледж.'] },
            { p: ['В 2005 году он стал электриком. Ремесло в семье передаётся по линии: двоюродный дед, ', { m: 'pet' }, ', ещё до войны учился на электрика в Костроме.'] },
          ],
        },
      },
    ],
  },

  ale: {
    pages: [
      {
        id: 'bio', icon: 'lucide:book-open', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Studies and service' },
            { p: ['Alex was born in Portland in October 1972, the son of ', { m: 'ser' }, ' and ', { m: 'lud' }, '.'] },
            { p: ['In 1989 he went to study in Boston, and in 1991 he did his army service there.'] },
            { p: ['From 1996 to 2001 he worked in the port logistics of Glasgow, far from the family house. The story of those years has a page of its own.'] },
            { p: ['In 2002 he married ', { m: 'eka' }, ' in Boston. Their daughter, ', { m: 'ali' }, ', was born in 2005, and they are also the adoptive parents of ', { m: 'mia' }, ' and ', { m: 'kai' }, '.'] },
          ],
          ru: [
            { h: 'Учёба и служба' },
            { p: ['Родился в Ярославле в октябре 1972 года. Отец — ', { m: 'ser' }, ', мать — ', { m: 'lud' }, '.'] },
            { p: ['В 1989 году он поехал учиться в Москву, а в 1991-м служил там в армии.'] },
            { p: ['С 1996 по 2001 год он работал в портовой логистике в Гамбурге, далеко от семейного дома. История тех лет записана на отдельной странице.'] },
            { p: ['В 2002 году его женой стала ', { m: 'eka' }, ', и они поженились в Москве. Их дочь, ', { m: 'ali' }, ', родилась в 2005 году, а ', { m: 'mia' }, ' и ', { m: 'kai' }, ' — их приёмные дети.'] },
          ],
        },
      },
      {
        id: 'ports', parent: 'bio', icon: 'lucide:ship', title: { en: 'Alex at the ports', ru: 'Алексей в портах' }, blocks: {
          en: [
            { h: 'Glasgow, 1996' },
            { img: 'ph07', caption: 'Alex leaves for port logistics work abroad, 1996' },
            { p: ['In the spring of 1996 Alex left Portland for a contract in the port of Glasgow, in Scotland. His days started before the cranes: he checked manifests, met the trucks at the gate, and learned to read a stowage plan the way his father, ', { m: 'ser' }, ', had taught him to read a drawing.'] },
            { h: 'Letters home' },
            { p: ['He wrote home every second week about the weather, the cafeteria food and a rain that did not stop for a month.'] },
            { q: 'Everything arrives somewhere in the end, even the boxes nobody asked for.' },
            { p: ['He came back to Boston in 2001, and the next year he married ', { m: 'eka' }, '.'] },
          ],
          ru: [
            { h: 'Гамбург, 1996' },
            { img: 'ph07', caption: 'Алексей уезжает работать в порт за границу, 1996' },
            { p: ['Весной 1996 года Алексей уехал из Ярославля на контракт в порту Гамбурга. Дни начинались до рассвета у кранов: он сверял манифесты, встречал грузовики у ворот и учился читать план погрузки так же, как отец, ', { m: 'ser' }, ', учил его читать чертёж.'] },
            { h: 'Письма домой' },
            { p: ['Он писал домой раз в две недели: о погоде, о столовой и о дожде, который не прекращался целый месяц.'] },
            { q: 'Всё где-нибудь да окажется, даже ящики, которые никто не заказывал.' },
            { p: ['В 2001 году он вернулся в Москву, а на следующий год его женой стала ', { m: 'eka' }, '.'] },
          ],
        },
      },
    ],
  },

  mia: {
    pages: [
      {
        id: 'bio', icon: 'lucide:backpack', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'School' },
            { p: ['Mia was born in Boston in June 1995. Her adoptive parents are ', { m: 'ale' }, ' and ', { m: 'eka' }, ', and she is the older sister of ', { m: 'ali' }, ' and ', { m: 'kai' }, '.'] },
            { p: ['She started elementary school in 2002 and received her high school diploma in 2013, both in Boston.'] },
            { q: 'A diploma is only paper. The friends are the part I keep.' },
          ],
          ru: [
            { h: 'Школа' },
            { p: ['Мия родилась в Москве в июне 1995 года. Её приёмные родители — ', { m: 'ale' }, ' и ', { m: 'eka' }, '. Младшие — ', { m: 'ali' }, ' и ', { m: 'kai' }, '.'] },
            { p: ['В 2002 году она пошла в начальную школу, а в 2013-м получила аттестат о среднем образовании. Обе школы были в Москве.'] },
            { q: 'Аттестат — это просто бумага. Друзья — вот что я сохраню.' },
          ],
        },
      },
    ],
  },

  kai: {
    pages: [
      {
        id: 'bio', icon: 'lucide:toy-brick', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { p: ['Kai was born in Boston in March 2009. His adoptive parents are ', { m: 'ale' }, ' and ', { m: 'eka' }, ', and his older sisters are ', { m: 'mia' }, ' and ', { m: 'ali' }, '.'] },
            { img: 'ph09', caption: 'Young cousins gather for a winter vacation, 2020' },
            { p: ['At the 2020 winter vacation he was the youngest cousin in the photograph, and he still remembers the sleds.'] },
            { p: ['He started elementary school in Boston in 2015.'] },
          ],
          ru: [
            { p: ['Кай родился в Москве в марте 2009 года. Приёмные родители — ', { m: 'ale' }, ' и ', { m: 'eka' }, '. Старшие сёстры — ', { m: 'mia' }, ' и ', { m: 'ali' }, '.'] },
            { img: 'ph09', caption: 'Молодые родственники собрались на зимних каникулах, 2020' },
            { p: ['На зимнем празднике 2020 года он был самым младшим из двоюродных на снимке. До сих пор он помнит санки.'] },
            { p: ['В 2015 году он пошёл в начальную школу в Москве.'] },
          ],
        },
      },
    ],
  },

  ali: {
    pages: [
      {
        id: 'bio', icon: 'lucide:eighth-note', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Music' },
            { p: ['Alice was born in Boston in December 2005, the daughter of ', { m: 'ale' }, ' and ', { m: 'eka' }, '. She started elementary school in 2012 and joined the music school in 2023, where she plays the piano.'] },
            { q: 'I like the sound before it becomes a tune.' },
            { p: ['Her older sister, ', { m: 'mia' }, ', and her younger brother, ', { m: 'kai' }, ', are always the first to ask for a tune.'] },
          ],
          ru: [
            { h: 'Музыка' },
            { p: ['Алиса родилась в Москве в декабре 2005 года. Родители — ', { m: 'ale' }, ' и ', { m: 'eka' }, '. В 2012 году она пошла в начальную школу, а в 2023-м поступила в музыкальную школу, где учится играть на фортепиано.'] },
            { q: 'Мне нравится звук до того, как он становится мелодией.' },
            { p: ['Старшая сестра, ', { m: 'mia' }, ', и младший брат, ', { m: 'kai' }, ', первыми просят что-нибудь сыграть.'] },
          ],
        },
      },
    ],
  },

  eka: {
    pages: [
      {
        id: 'bio', icon: 'lucide:landmark', title: { en: 'Biography', ru: 'Биография' }, blocks: {
          en: [
            { h: 'Studies and work' },
            { p: ['Kate was born in Boston in January 1974, the daughter of ', { m: 'don' }, ' and ', { m: 'gre' }, '. She went to art school in 1992 and took her university degree in 1996.'] },
            { p: ['In 1998 she became an assistant to an architect, drawing other people’s houses with a pencil that was always too short. She had married ', { m: 'gle' }, ' in 1994, and that marriage ended in divorce in 1998.'] },
            { img: 'ph08', caption: 'Alex and Kate marry in Boston, 2002' },
            { p: ['In 2002 she married ', { m: 'ale' }, '. Their daughter, ', { m: 'ali' }, ', was born in 2005.'] },
            { q: 'A drawing is a promise to a family that has not been born yet.' },
          ],
          ru: [
            { h: 'Учёба и работа' },
            { p: ['Екатерина родилась в Москве в январе 1974 года. Родители — ', { m: 'don' }, ' и ', { m: 'gre' }, '. В 1992 году она поступила в художественную школу, а в 1996-м получила университетский диплом.'] },
            { p: ['В 1998 году она стала помощницей архитектора и чертила чужие дома карандашом, который всегда был слишком короток. В 1994 году она вышла замуж за ', { m: 'gle', as: 'Глеба Олеговича Громова' }, ', а в 1998 году они развелись.'] },
            { img: 'ph08', caption: 'Алексей и Екатерина поженились в Москве, 2002' },
            { p: ['В 2002 году её мужем стал ', { m: 'ale' }, '. Их дочь, ', { m: 'ali' }, ', родилась в 2005 году.'] },
            { q: 'Чертёж — это обещание семье, которая ещё не родилась.' },
          ],
        },
      },
      {
        id: 'letters', parent: 'bio', icon: 'lucide:mails', title: { en: "Kate's letters from Boston", ru: 'Письма Екатерины из Москвы' }, blocks: {
          en: [
            { h: 'Boston, 1982' },
            { q: 'Dear Mom, Rob and I are fine. Dad has taken the car and the good armchairs, but we have the apartment and the cat, so please do not worry. Write soon and tell me what you have been reading.' },
            { h: 'Boston, 1992' },
            { q: 'Dear Mom, I start at the art school in September. They want us to draw everything, even the radiators. I think they are right. Love, Kate.' },
            { h: 'Boston, 1998' },
            { q: 'Dear Mom, I have a job with an architect now, drawing other people’s houses. I have also decided that living on my own suits me for a while. Please do not fret. Love, Kate.' },
            { p: ['This text and everyone in the demo family are invented.'] },
          ],
          ru: [
            { h: 'Москва, 1982' },
            { q: 'Дорогая мама, мы с Робертом в порядке. Папа забрал машину и хорошие кресла, но квартира у нас и кошка тоже, так что не волнуйся. Напиши скорее и расскажи, что ты читаешь.' },
            { h: 'Москва, 1992' },
            { q: 'Дорогая мама, в сентябре я поступаю в художественную школу. Нас заставляют рисовать всё, даже батареи. Думаю, они правы. Целую, Катя.' },
            { h: 'Москва, 1998' },
            { q: 'Дорогая мама, у меня теперь есть работа в бюро архитектора: рисую чужие дома. Ещё я решила, что жить одной мне пока подходит. Не волнуйся. Целую, Катя.' },
            { p: ['Этот текст и все люди в демо-семье вымышлены.'] },
          ],
        },
      },
    ],
  },
}
