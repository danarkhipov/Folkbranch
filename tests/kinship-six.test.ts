// What German, French, Italian, Polish, Brazilian Portuguese and Ukrainian must call each relative, in one invented family
// that holds every relation. Every word here is written by hand: nothing is taken from what the code answers.
import { describe, expect, it } from 'vitest'
import { Family, KINSHIP_WORDS, yourTerm } from '../lib/kinship'
import { translate } from '../lib/i18n'
import { LANGS } from '../lib/languages'
import type { Graph, Lang, Sex } from '../lib/types'

const SIX = ['de', 'fr', 'it', 'pl', 'pt-BR', 'uk'] as const

const people: Record<string, Sex> = {
  // Me, my two marriages, parents and the lines above them.
  me: 'M', wife: 'F', ex: 'F', dad: 'M', mum: 'F', pgf: 'M', pgm: 'F', mgf: 'M', mgm: 'F', ggf: 'M', ggm: 'F', gggf: 'M', ggggf: 'M', g5: 'M', mggf: 'M',
  // Brothers and sisters of every kind.
  bro: 'M', sis: 'F', dadEx: 'F', halfBro: 'M', stepDad: 'M', halfSis: 'F', stepDadEx: 'F', stepSis: 'F', stepGF: 'M', adoBro: 'M', adoBroSon: 'M', fosterSis: 'F',
  // Uncles, aunts and cousins.
  pUnc: 'M', pUncW: 'F', pAunt: 'F', mUnc: 'M', mAunt: 'F', mAuntH: 'M', cous: 'F', cousH: 'M', cousSon: 'M', cousGD: 'F', cousM: 'M', cousMW: 'F', cousU: 'U', cousUH: 'M',
  grU: 'M', grUW: 'F', grUson: 'M', second: 'M', secondW: 'F', secondSon: 'M', grA: 'F', grAdau: 'F', gguU: 'M', ggUson: 'M', ggUgson: 'M', gggSis: 'F',
  // Nephews and nieces.
  broSon: 'M', broKid: 'U', broGSon: 'M', broGGSon: 'M', sisDau: 'F', sisGDau: 'F', broW: 'F', sisH: 'M',
  // Descendants.
  son: 'M', dau: 'F', kid: 'U', sonW: 'F', dauH: 'M', gson: 'M', gdau: 'F', ggson: 'M', gggdau: 'F', adoDau: 'F', fosterSon: 'M',
  // My wife's family.
  wDad: 'M', wMum: 'F', wStep: 'M', wBro: 'M', wSis: 'F', wGF: 'M', wUnc: 'M', wCous: 'F', wExH: 'M', wPrev: 'M', wOnly: 'F',
  // Someone with one parent on record, and that parent's wife.
  lone: 'M', lonePa: 'M', lonePs: 'F',
}
/** child, parents, kind of the link */
const born: [string, string[], string?][] = [
  ['ggggf', ['g5']], ['gggf', ['ggggf']], ['gggSis', ['ggggf']], ['ggf', ['gggf']], ['gguU', ['gggf']], ['pgf', ['ggf', 'ggm']], ['grU', ['ggf', 'ggm']],
  ['mgm', ['mggf']], ['grA', ['mggf']], ['ggUson', ['gguU']], ['ggUgson', ['ggUson']],
  ['dad', ['pgf', 'pgm']], ['pUnc', ['pgf', 'pgm']], ['pAunt', ['pgf', 'pgm']], ['mum', ['mgf', 'mgm']], ['mUnc', ['mgf', 'mgm']], ['mAunt', ['mgf', 'mgm']],
  ['grUson', ['grU']], ['second', ['grUson']], ['secondSon', ['second']], ['grAdau', ['grA']],
  ['me', ['dad', 'mum']], ['bro', ['dad', 'mum']], ['sis', ['dad', 'mum']], ['halfBro', ['dad', 'dadEx']], ['halfSis', ['mum', 'stepDad']], ['stepSis', ['stepDad', 'stepDadEx']], ['stepDad', ['stepGF']],
  ['adoBro', ['dad', 'mum'], 'adopted'], ['adoBroSon', ['adoBro']], ['fosterSis', ['dad', 'mum'], 'foster'],
  ['cous', ['pUnc', 'pUncW']], ['cousSon', ['cous', 'cousH']], ['cousGD', ['cousSon']], ['cousM', ['mAunt', 'mAuntH']], ['cousU', ['mUnc']],
  ['broSon', ['bro', 'broW']], ['broKid', ['bro', 'broW']], ['broGSon', ['broSon']], ['broGGSon', ['broGSon']], ['sisDau', ['sis', 'sisH']], ['sisGDau', ['sisDau']],
  ['son', ['me', 'wife']], ['kid', ['me', 'wife']], ['dau', ['me', 'ex']], ['gson', ['son', 'sonW']], ['gdau', ['dau', 'dauH']], ['ggson', ['gson']], ['gggdau', ['ggson']],
  ['adoDau', ['me', 'wife'], 'adopted'], ['fosterSon', ['me', 'wife'], 'foster'],
  ['wife', ['wDad', 'wMum']], ['wBro', ['wDad', 'wMum']], ['wSis', ['wDad', 'wMum']], ['wDad', ['wGF']], ['wUnc', ['wGF']], ['wCous', ['wUnc']],
  ['wPrev', ['wife', 'wExH']], ['wOnly', ['wife']], ['lone', ['lonePa']],
  // Step links written down: my mother's and my mother-in-law's second husbands.
  ['me', ['stepDad'], 'step'], ['wife', ['wStep'], 'step'],
]
const married: [string, string][] = [
  ['me', 'wife'], ['me', 'ex'], ['dad', 'mum'], ['dad', 'dadEx'], ['mum', 'stepDad'], ['wMum', 'wStep'], ['wDad', 'wMum'], ['lonePa', 'lonePs'],
  ['pUnc', 'pUncW'], ['mAunt', 'mAuntH'], ['cous', 'cousH'], ['cousM', 'cousMW'], ['cousU', 'cousUH'], ['grU', 'grUW'], ['second', 'secondW'],
  ['bro', 'broW'], ['sis', 'sisH'], ['son', 'sonW'], ['dau', 'dauH'],
]
const graph = {
  persons: Object.entries(people).map(([id, sex]) => ({ id, sex })),
  parentChild: born.flatMap(([childId, parents, kind = 'birth']) => parents.map((parentId) => ({ id: `${parentId}-${childId}`, parentId, childId, kind }))),
  unions: married.map(([aId, bId], i) => ({ id: `u${i}`, aId, bId, ...(bId === 'ex' ? { endKind: 'divorced', endDate: '2001' } : {}) })),
} as unknown as Graph
const family = new Family(graph)

/** from, to, German, French, Italian, Polish, Brazilian Portuguese, Ukrainian */
type Row = [string, string, string, string, string, string, string, string]

const DIRECT: Row[] = [
  ['me', 'dad', 'Vater', 'père', 'padre', 'ojciec', 'pai', 'батько'],
  ['me', 'mum', 'Mutter', 'mère', 'madre', 'matka', 'mãe', 'мати'],
  ['me', 'pgf', 'Großvater', 'grand-père', 'nonno', 'dziadek', 'avô', 'дід'],
  ['me', 'mgm', 'Großmutter', 'grand-mère', 'nonna', 'babcia', 'avó', 'бабуся'],
  ['me', 'ggf', 'Urgroßvater', 'arrière-grand-père', 'bisnonno', 'pradziadek', 'bisavô', 'прадід'],
  ['me', 'ggm', 'Urgroßmutter', 'arrière-grand-mère', 'bisnonna', 'prababcia', 'bisavó', 'прабабуся'],
  ['me', 'gggf', 'Ururgroßvater', 'arrière-arrière-grand-père', 'trisnonno', 'prapradziadek', 'trisavô', 'прапрадід'],
  ['me', 'ggggf', 'Urururgroßvater', 'arrière-arrière-arrière-grand-père', 'quadrisnonno', 'praprapradziadek', 'tetravô', 'прапрапрадід'],
  ['me', 'g5', '4-fach-Urgroßvater', 'aïeul à 6 générations', 'quintisnonno', '4×pradziadek', 'pentavô', '4×прадід'],
  ['me', 'son', 'Sohn', 'fils', 'figlio', 'syn', 'filho', 'син'],
  ['me', 'dau', 'Tochter', 'fille', 'figlia', 'córka', 'filha', 'дочка'],
  ['me', 'kid', 'Kind', 'enfant', 'figlio o figlia', 'dziecko', 'filho ou filha', 'дитина'],
  ['me', 'gson', 'Enkel', 'petit-fils', 'nipote', 'wnuk', 'neto', 'онук'],
  ['me', 'gdau', 'Enkelin', 'petite-fille', 'nipote', 'wnuczka', 'neta', 'онука'],
  ['me', 'ggson', 'Urenkel', 'arrière-petit-fils', 'pronipote', 'prawnuk', 'bisneto', 'правнук'],
  ['me', 'gggdau', 'Ururenkelin', 'arrière-arrière-petite-fille', 'trisnipote', 'praprawnuczka', 'trineta', 'праправнучка'],
  ['gggdau', 'me', 'Ururgroßvater', 'arrière-arrière-grand-père', 'trisnonno', 'prapradziadek', 'trisavô', 'прапрадід'],
]

const SIBLINGS: Row[] = [
  ['me', 'bro', 'Bruder', 'frère', 'fratello', 'brat', 'irmão', 'брат'],
  ['me', 'sis', 'Schwester', 'sœur', 'sorella', 'siostra', 'irmã', 'сестра'],
  ['me', 'halfBro', 'Halbbruder', 'demi-frère', 'fratellastro', 'brat przyrodni', 'meio-irmão', 'єдинокровний брат'],
  ['me', 'halfSis', 'Halbschwester', 'demi-sœur', 'sorellastra', 'siostra przyrodnia', 'meia-irmã', 'єдиноутробна сестра'],
  ['me', 'stepSis', 'Stiefschwester', 'quasi-sœur', 'sorella acquisita', 'siostra przybrana', 'irmã postiça', 'зведена сестра'],
  ['me', 'adoBro', 'Adoptivbruder', 'frère adoptif', 'fratello adottivo', 'brat adoptowany', 'irmão adotivo', 'усиновлений брат'],
  ['adoBro', 'bro', 'Adoptivbruder', 'frère adoptif', 'fratello adottivo', 'brat adopcyjny', 'irmão adotivo', 'брат за усиновленням'],
  ['me', 'fosterSis', 'Pflegeschwester', 'sœur d’accueil', 'sorella in affido', 'siostra zastępcza', 'irmã de criação', 'прийомна сестра'],
]

const UNCLES: Row[] = [
  ['me', 'pUnc', 'Onkel', 'oncle', 'zio', 'stryj', 'tio', 'дядько'],
  ['me', 'mUnc', 'Onkel', 'oncle', 'zio', 'wuj', 'tio', 'дядько'],
  ['me', 'pAunt', 'Tante', 'tante', 'zia', 'ciotka', 'tia', 'тітка'],
  ['pUnc', 'me', 'Neffe', 'neveu', 'nipote', 'bratanek', 'sobrinho', 'племінник'],
  ['mUnc', 'me', 'Neffe', 'neveu', 'nipote', 'siostrzeniec', 'sobrinho', 'племінник'],
  ['me', 'grU', 'Großonkel', 'grand-oncle', 'prozio', 'brat dziadka', 'tio-avô', 'двоюрідний дід'],
  ['grU', 'me', 'Großneffe', 'petit-neveu', 'pronipote', 'wnuk brata', 'sobrinho-neto', 'онучатий племінник'],
  ['me', 'grA', 'Großtante', 'grand-tante', 'prozia', 'siostra babci', 'tia-avó', 'двоюрідна бабуся'],
  ['grA', 'me', 'Großneffe', 'petit-neveu', 'pronipote', 'wnuk siostry', 'sobrinho-neto', 'онучатий племінник'],
  ['me', 'gguU', 'Urgroßonkel', 'arrière-grand-oncle', 'fratello del bisnonno', 'brat pradziadka', 'tio-bisavô', 'двоюрідний прадід'],
  ['gguU', 'me', 'Urgroßneffe', 'arrière-petit-neveu', 'pronipote del fratello', 'prawnuk brata', 'sobrinho-bisneto', 'правнучатий племінник'],
  ['me', 'gggSis', 'Ururgroßtante', 'arrière-arrière-grand-tante', 'sorella del trisnonno', 'siostra prapradziadka', 'tia-trisavó', 'двоюрідна прапрабабуся'],
]

const NEPHEWS: Row[] = [
  ['me', 'broSon', 'Neffe', 'neveu', 'nipote', 'bratanek', 'sobrinho', 'племінник'],
  ['me', 'sisDau', 'Nichte', 'nièce', 'nipote', 'siostrzenica', 'sobrinha', 'племінниця'],
  ['me', 'broKid', 'Neffe oder Nichte', 'neveu ou nièce', 'nipote', 'bratanek lub bratanica', 'sobrinho ou sobrinha', 'племінник або племінниця'],
  ['me', 'broGSon', 'Großneffe', 'petit-neveu', 'pronipote', 'wnuk brata', 'sobrinho-neto', 'онучатий племінник'],
  ['me', 'sisGDau', 'Großnichte', 'petite-nièce', 'pronipote', 'wnuczka siostry', 'sobrinha-neta', 'онучата племінниця'],
  ['me', 'broGGSon', 'Urgroßneffe', 'arrière-petit-neveu', 'pronipote del fratello', 'prawnuk brata', 'sobrinho-bisneto', 'правнучатий племінник'],
  ['me', 'adoBroSon', 'Adoptivneffe', 'neveu adoptif', 'nipote adottivo', 'bratanek adoptowany', 'sobrinho adotivo', 'усиновлений племінник'],
]

const COUSINS: Row[] = [
  ['me', 'cous', 'Cousine', 'cousine germaine', 'cugina', 'kuzynka', 'prima', 'двоюрідна сестра'],
  ['cous', 'me', 'Cousin', 'cousin germain', 'cugino', 'kuzyn', 'primo', 'двоюрідний брат'],
  ['me', 'cousM', 'Cousin', 'cousin germain', 'cugino', 'kuzyn', 'primo', 'двоюрідний брат'],
  ['me', 'cousU', 'Cousin oder Cousine', 'cousin germain ou cousine germaine', 'cugino o cugina', 'kuzyn lub kuzynka', 'primo ou prima', 'двоюрідний брат або двоюрідна сестра'],
  ['me', 'cousSon', 'Neffe 2. Grades', 'neveu à la mode de Bretagne', 'figlio della cugina', 'syn kuzynki', 'filho da prima', 'двоюрідний племінник'],
  ['me', 'cousGD', 'Großnichte 2. Grades', 'petite-fille de la cousine germaine', 'nipote della cugina', 'wnuczka kuzynki', 'neta da prima', 'двоюрідна онучата племінниця'],
  ['me', 'grUson', 'Onkel 2. Grades', 'oncle à la mode de Bretagne', 'cugino del padre', 'kuzyn ojca', 'primo do pai', 'двоюрідний дядько'],
  ['grUson', 'me', 'Neffe 2. Grades', 'neveu à la mode de Bretagne', 'figlio del cugino', 'syn kuzyna', 'filho do primo', 'двоюрідний племінник'],
  ['me', 'grAdau', 'Tante 2. Grades', 'tante à la mode de Bretagne', 'cugina della madre', 'kuzynka matki', 'prima da mãe', 'двоюрідна тітка'],
  ['me', 'second', 'Cousin 2. Grades', 'cousin issu de germain', 'cugino di secondo grado', 'kuzyn drugiego stopnia', 'primo de segundo grau', 'троюрідний брат'],
  ['me', 'secondSon', 'Neffe 3. Grades', 'fils du cousin issu de germain', 'figlio del cugino di secondo grado', 'syn kuzyna drugiego stopnia', 'filho do primo de segundo grau', 'троюрідний племінник'],
  ['me', 'ggUson', 'Großonkel 2. Grades', 'cousin germain du grand-père', 'cugino del nonno', 'kuzyn dziadka', 'primo do avô', 'троюрідний дід'],
  ['me', 'ggUgson', 'Onkel 3. Grades', 'cousin issu de germain du père', 'cugino di secondo grado del padre', 'kuzyn drugiego stopnia ojca', 'primo de segundo grau do pai', 'троюрідний дядько'],
]

const IN_LAWS: Row[] = [
  ['me', 'wife', 'Ehefrau', 'épouse', 'moglie', 'żona', 'esposa', 'дружина'],
  ['wife', 'me', 'Ehemann', 'époux', 'marito', 'mąż', 'marido', 'чоловік'],
  // A former wife reads "wife", as in every language of the app: the relation does not carry how a marriage ended.
  ['me', 'ex', 'Ehefrau', 'épouse', 'moglie', 'żona', 'esposa', 'дружина'],
  ['me', 'wDad', 'Schwiegervater', 'beau-père', 'suocero', 'teść', 'sogro', 'тесть'],
  ['me', 'wMum', 'Schwiegermutter', 'belle-mère', 'suocera', 'teściowa', 'sogra', 'теща'],
  ['wife', 'dad', 'Schwiegervater', 'beau-père', 'suocero', 'teść', 'sogro', 'свекор'],
  ['wife', 'mum', 'Schwiegermutter', 'belle-mère', 'suocera', 'teściowa', 'sogra', 'свекруха'],
  ['wDad', 'me', 'Schwiegersohn', 'gendre', 'genero', 'zięć', 'genro', 'зять'],
  ['dad', 'wife', 'Schwiegertochter', 'belle-fille', 'nuora', 'synowa', 'nora', 'невістка'],
  ['me', 'wBro', 'Schwager', 'beau-frère', 'cognato', 'szwagier', 'cunhado', 'шурин'],
  ['me', 'wSis', 'Schwägerin', 'belle-sœur', 'cognata', 'szwagierka', 'cunhada', 'своячка'],
  ['wife', 'bro', 'Schwager', 'beau-frère', 'cognato', 'szwagier', 'cunhado', 'дівер'],
  ['wife', 'sis', 'Schwägerin', 'belle-sœur', 'cognata', 'szwagierka', 'cunhada', 'зовиця'],
  ['me', 'broW', 'Schwägerin', 'belle-sœur', 'cognata', 'bratowa', 'cunhada', 'невістка'],
  ['me', 'sisH', 'Schwager', 'beau-frère', 'cognato', 'szwagier', 'cunhado', 'зять'],
  ['me', 'sonW', 'Schwiegertochter', 'belle-fille', 'nuora', 'synowa', 'nora', 'невістка'],
  ['me', 'dauH', 'Schwiegersohn', 'gendre', 'genero', 'zięć', 'genro', 'зять'],
  ['me', 'pUncW', 'Ehefrau des Onkels', 'épouse de l’oncle', 'moglie dello zio', 'żona stryja', 'esposa do tio', 'дружина дядька'],
  ['me', 'mAuntH', 'Ehemann der Tante', 'époux de la tante', 'marito della zia', 'mąż ciotki', 'marido da tia', 'чоловік тітки'],
  ['me', 'cousH', 'Ehemann der Cousine', 'époux de la cousine germaine', 'marito della cugina', 'mąż kuzynki', 'marido da prima', 'чоловік двоюрідної сестри'],
  ['me', 'cousMW', 'Ehefrau des Cousins', 'épouse du cousin germain', 'moglie del cugino', 'żona kuzyna', 'esposa do primo', 'дружина двоюрідного брата'],
  ['me', 'cousUH', 'Ehemann des Cousins oder der Cousine', 'époux du cousin germain ou de la cousine germaine', 'marito del cugino o della cugina', 'mąż kuzyna lub kuzynki', 'marido do primo ou da prima', 'чоловік двоюрідного брата або двоюрідної сестри'],
  ['me', 'grUW', 'Ehefrau des Großonkels', 'épouse du grand-oncle', 'moglie del prozio', 'żona brata dziadka', 'esposa do tio-avô', 'дружина двоюрідного діда'],
  ['me', 'secondW', 'Ehefrau des Cousins 2. Grades', 'épouse du cousin issu de germain', 'moglie del cugino di secondo grado', 'żona kuzyna drugiego stopnia', 'esposa do primo de segundo grau', 'дружина троюрідного брата'],
  ['me', 'wUnc', 'Onkel der Ehefrau', 'oncle de l’épouse', 'zio della moglie', 'stryj żony', 'tio da esposa', 'дядько дружини'],
  ['me', 'wCous', 'Cousine der Ehefrau', 'cousine germaine de l’épouse', 'cugina della moglie', 'kuzynka żony', 'prima da esposa', 'двоюрідна сестра дружини'],
  ['me', 'wGF', 'Großvater der Ehefrau', 'grand-père de l’épouse', 'nonno della moglie', 'dziadek żony', 'avô da esposa', 'дід дружини'],
  ['me', 'wStep', 'Stiefvater der Ehefrau', 'beau-père de l’épouse (conjoint du parent)', 'patrigno della moglie', 'ojczym żony', 'padrasto da esposa', 'вітчим дружини'],
]

const STEP_ADOPTED_FOSTER: Row[] = [
  ['me', 'stepDad', 'Stiefvater', 'beau-père (conjoint du parent)', 'patrigno', 'ojczym', 'padrasto', 'вітчим'],
  ['me', 'dadEx', 'Stiefmutter', 'belle-mère (conjointe du parent)', 'matrigna', 'macocha', 'madrasta', 'мачуха'],
  ['stepDad', 'me', 'Stiefsohn', 'beau-fils (fils du conjoint)', 'figliastro', 'pasierb', 'enteado', 'пасинок'],
  ['dadEx', 'sis', 'Stieftochter', 'belle-fille (fille du conjoint)', 'figliastra', 'pasierbica', 'enteada', 'падчерка'],
  ['me', 'stepGF', 'Stiefgroßvater', 'grand-père par alliance', 'nonno acquisito', 'dziadek przybrany', 'avô postiço', 'нерідний дід'],
  ['me', 'wPrev', 'Stiefsohn', 'beau-fils (fils du conjoint)', 'figliastro', 'pasierb', 'enteado', 'пасинок'],
  // The other parent is not on record: nobody is called a step-relative.
  ['me', 'wOnly', 'Tochter der Ehefrau', 'fille de l’épouse', 'figlia della moglie', 'córka żony', 'filha da esposa', 'дочка дружини'],
  ['lone', 'lonePs', 'Ehefrau des Vaters', 'épouse du père', 'moglie del padre', 'żona ojca', 'esposa do pai', 'дружина батька'],
  ['lonePs', 'lone', 'Sohn des Ehemanns', 'fils de l’époux', 'figlio del marito', 'syn męża', 'filho do marido', 'син чоловіка'],
  ['me', 'adoDau', 'Adoptivtochter', 'fille adoptive', 'figlia adottiva', 'córka adoptowana', 'filha adotiva', 'удочерена дочка'],
  ['adoDau', 'me', 'Adoptivvater', 'père adoptif', 'padre adottivo', 'ojciec adopcyjny', 'pai adotivo', 'батько-усиновлювач'],
  ['adoBro', 'dad', 'Adoptivvater', 'père adoptif', 'padre adottivo', 'ojciec adopcyjny', 'pai adotivo', 'батько-усиновлювач'],
  ['adoBro', 'pgf', 'Adoptivgroßvater', 'grand-père adoptif', 'nonno adottivo', 'dziadek adopcyjny', 'avô adotivo', 'дід за усиновленням'],
  ['me', 'fosterSon', 'Pflegesohn', 'fils accueilli', 'figlio in affido', 'wychowanek', 'filho de criação', 'прийомний син'],
  ['fosterSon', 'me', 'Pflegevater', 'père d’accueil', 'padre affidatario', 'ojciec zastępczy', 'pai de criação', 'прийомний батько'],
  ['fosterSis', 'mum', 'Pflegemutter', 'mère d’accueil', 'madre affidataria', 'matka zastępcza', 'mãe de criação', 'прийомна мати'],
]

/** "your …", as the chart writes it on the card of someone related to the reader. */
const YOURS: Row[] = [
  ['me', 'mum', 'deine Mutter', 'ta mère', 'tua madre', 'twoja matka', 'sua mãe', 'твоя мати'],
  ['me', 'pgf', 'dein Großvater', 'ton grand-père', 'tuo nonno', 'twój dziadek', 'seu avô', 'твій дід'],
  ['me', 'sis', 'deine Schwester', 'ta sœur', 'tua sorella', 'twoja siostra', 'sua irmã', 'твоя сестра'],
  ['me', 'adoBro', 'dein Adoptivbruder', 'ton frère adoptif', 'il tuo fratello adottivo', 'twój brat adoptowany', 'seu irmão adotivo', 'твій усиновлений брат'],
  ['me', 'second', 'dein Cousin 2. Grades', 'ton cousin issu de germain', 'tuo cugino di secondo grado', 'twój kuzyn drugiego stopnia', 'seu primo de segundo grau', 'твій троюрідний брат'],
  ['me', 'grUson', 'dein Onkel 2. Grades', 'ton oncle à la mode de Bretagne', 'il cugino di tuo padre', 'kuzyn twojego ojca', 'o primo do seu pai', 'твій двоюрідний дядько'],
  ['me', 'cousH', 'der Ehemann deiner Cousine', 'l’époux de ta cousine germaine', 'il marito di tua cugina', 'mąż twojej kuzynki', 'o marido da sua prima', 'чоловік твоєї двоюрідної сестри'],
  ['me', 'wCous', 'die Cousine deiner Ehefrau', 'la cousine germaine de ton épouse', 'la cugina di tua moglie', 'kuzynka twojej żony', 'a prima da sua esposa', 'двоюрідна сестра твоєї дружини'],
  ['me', 'broKid', 'dein Neffe oder deine Nichte', 'ton neveu ou ta nièce', 'tuo nipote', 'twój bratanek lub twoja bratanica', 'seu sobrinho ou sua sobrinha', 'твій племінник або твоя племінниця'],
  ['stepDad', 'me', 'dein Stiefsohn', 'ton beau-fils (fils du conjoint)', 'il tuo figliastro', 'twój pasierb', 'seu enteado', 'твій пасинок'],
  ['me', 'wOnly', 'die Tochter deiner Ehefrau', 'la fille de ton épouse', 'la figlia di tua moglie', 'córka twojej żony', 'a filha da sua esposa', 'дочка твоєї дружини'],
]

const label = (from: string, to: string, lang: Lang) => family.relation(from, to, lang)?.label ?? ''
const row = (from: string, to: string, say: (lang: Lang) => string): Row => [from, to, ...SIX.map(say)] as unknown as Row

describe.each([
  ['parents, children and the lines above and below', DIRECT],
  ['brothers and sisters', SIBLINGS],
  ['uncles and aunts, and back', UNCLES],
  ['nephews and nieces', NEPHEWS],
  ['cousins by degree and removal', COUSINS],
  ['spouses and in-laws', IN_LAWS],
  ['step, adopted and foster', STEP_ADOPTED_FOSTER],
] as [string, Row[]][])('%s', (_name, rows) => {
  it.each(rows)('%s calls %s', (from, to, ...words) => {
    expect(row(from, to, (lang) => label(from, to, lang))).toEqual([from, to, ...words])
  })
})

describe('your relative', () => {
  it.each(YOURS)('%s reads on the card of %s', (from, to, ...words) => {
    expect(row(from, to, (lang) => yourTerm(label(from, to, lang), people[to], lang))).toEqual([from, to, ...words])
  })
})

describe('half-siblings through a parent whose sex is not known', () => {
  const half = new Family({
    persons: [{ id: 'a', sex: 'M' }, { id: 'b', sex: 'F' }, { id: 'p', sex: 'U' }, { id: 'x', sex: 'F' }, { id: 'y', sex: 'F' }],
    parentChild: [['p', 'a'], ['p', 'b'], ['x', 'a'], ['y', 'b']].map(([parentId, childId]) => ({ id: parentId + childId, parentId, childId, kind: 'birth' })),
    unions: [],
  } as unknown as Graph)
  it('are named without a side', () => {
    // "a" has a birth parent of unknown sex first on the path.
    expect(SIX.map((lang) => half.relation('a', 'b', lang)!.label)).toEqual(['Halbschwester', 'demi-sœur', 'sorellastra', 'siostra przyrodnia', 'meia-irmã', 'неповнорідна сестра'])
  })
})

describe('a person whose sex is not known, in a phrase', () => {
  const [de, pl, uk] = [KINSHIP_WORDS.de!, KINSHIP_WORDS.pl!, KINSHIP_WORDS.uk!]
  it('keeps each word its own article and possessive', () => {
    expect(de.your(de.partnersChild('U', 'U'), 'U')).toBe('das Kind deines Ehepartners')
    expect(pl.your(pl.inLawViaSpouse('1,0', 'M', 'U', 'U')!, 'U')).toBe('twój teść lub twoja teściowa')
    expect(pl.your(pl.foster('dziecko', 'U'), 'U')).toBe('twój wychowanek lub twoja wychowanka')
    expect(uk.your(uk.inLawViaSpouse('1,1', 'M', 'U', 'U')!, 'U')).toBe('твій дівер або твій шурин або твоя зовиця або твоя своячка')
    expect(uk.your(uk.parentsPartner('M', 'U'), 'M')).toBe('чоловік одного з твоїх батьків')
  })
  it('puts a Polish adjective on the heads of a phrase, never inside its genitive', () => {
    const term = pl.blood(4, 1, 'U', false, undefined, Array<Sex>(6).fill('U'))
    expect(term).toBe('brat lub siostra pradziadka lub prababci')
    expect(pl.adopted(term, 'U')).toBe('adopcyjny brat lub adopcyjna siostra pradziadka lub prababci')
    expect(pl.your(term, 'U')).toBe('brat lub siostra twojego pradziadka lub prababci')
    expect(pl.kinSpouse(term, 'F', 'U')).toBe('żona brata lub siostry pradziadka lub prababci')
  })
})

describe('the other parent of a child, when a person has married twice', () => {
  it('is added in each language without declining the name', () => {
    expect(SIX.map((lang) => translate(lang, 'by {name}').replace('{name}', 'Lucy'))).toEqual(['von Lucy', 'avec Lucy', 'con Lucy', 'drugi rodzic: Lucy', 'com Lucy', 'від: Lucy'])
  })
})

// English kin words that are not also a word of another language ("son" is French for "his", so it is matched on its own).
const ENGLISH = /\b(father|mother|grandfather|grandmother|grandparent|grandson|granddaughter|grandchild|great-|aunt|uncle|wife|husband|spouse|daughter|child|brother|sister|sibling|nephew|niece\b(?!\p{L})|step(father|mother|son|daughter|brother|sister|child)|step-|half-|foster|adopted|in-law|removed|first|second|third|partner’s|partner's|your)\b/iu
/** "adoptive" is English, and also the French of a woman's "adoptif". */
const english = (lang: Lang, said: string) => ENGLISH.test(said) || (lang !== 'fr' && /\badoptive\b/i.test(said))
const ids = Object.keys(people)
const pairs = ids.flatMap((a) => ids.filter((b) => b !== a).map((b) => [a, b] as const))

describe('no interface language answers with an English word', () => {
  it('has a table for every language a person can choose', () => {
    expect(LANGS.filter((lang) => !KINSHIP_WORDS[lang])).toEqual([])
  })

  it.each(LANGS.filter((lang) => lang !== 'en'))('%s: every pair in the family, and "your"', (lang) => {
    const wrong: string[] = []
    for (const [a, b] of pairs) {
      const source = family.relation(a, b, 'en')
      const own = family.relation(a, b, lang)
      expect(!!own, `${a} → ${b}`).toBe(!!source)
      if (!source || !own) continue
      for (const said of [own.label, yourTerm(own.label, people[b], lang)])
        if (!said.trim() || said === source.label || english(lang, said) || /undefined|null|NaN/.test(said) || (['ru', 'uk'].includes(lang) && /[a-z]/i.test(said))) wrong.push(`${a} → ${b}: ${said}`)
    }
    expect(wrong).toEqual([])
  })

  it.each(SIX)('%s: any distance and any sex has a word of its own', (lang) => {
    const T = KINSHIP_WORDS[lang]!
    for (let up = 0; up <= 9; up++) for (let down = 0; down <= 9; down++) if (up || down) for (const s of ['M', 'F', 'U'] as Sex[]) {
      // The way up and down with women and men on it, and with nobody's sex known.
      for (const through of ['M', 'F', 'U'] as Sex[]) {
        const term = T.blood(up, down, s, false, undefined, Array<Sex>(up + down + 1).fill(through))
        for (const said of [term, T.your(term, s), T.kinSpouse(term, 'F', s), T.spouseKin(term, 'F'), T.adopted(term, s), T.foster(term, s), T.stepKin(term, s, up, down)]) {
          expect(said, `${up},${down},${s}`).toMatch(/\p{L}/u)
          expect(said, `${up},${down},${s}`).not.toMatch(/undefined|NaN|null|\[/)
          expect(english(lang, said), said).toBe(false)
          expect(said, `${up},${down},${s}`).not.toMatch(lang === 'uk' ? /[a-z]/i : /[а-яё]/i)
        }
      }
    }
  })

  it.each(['pl', 'uk'] as const)('%s: whose husband or wife is said in the genitive', (lang) => {
    const T = KINSHIP_WORDS[lang]!
    for (let up = 0; up <= 7; up++) for (let down = 0; down <= 7; down++) if (up || down) for (const s of ['M', 'F'] as Sex[]) for (const half of [false, true]) {
      const term = T.blood(up, down, s, half, 'paternal', Array<Sex>(up + down + 1).fill('M'))
      for (const t of [term, T.adopted(term, s), T.adopted(term, s, true), T.foster(term, s)]) {
        const said = T.kinSpouse(t, 'F', s)
        expect(said.endsWith(` ${t}`), said).toBe(false)
      }
    }
  })
})

describe('a relation reads both ways', () => {
  it('names both sides or neither, as near by blood from one as from the other', () => {
    for (const [a, b] of pairs) {
      const there = family.relation(a, b, 'de'), back = family.relation(b, a, 'de')
      expect([!!there, there?.blood, there?.blood ? there.degree : 0], `${a} ↔ ${b}`).toEqual([!!back, back?.blood, back?.blood ? back.degree : 0])
    }
  })

  // One side of a pair and the other: a man's word both ways.
  const COUNTERPARTS: [number, number, string, string, string, string, string, string][] = [
    [1, 0, 'Vater|Sohn', 'père|fils', 'padre|figlio', 'ojciec|syn', 'pai|filho', 'батько|син'],
    [2, 0, 'Großvater|Enkel', 'grand-père|petit-fils', 'nonno|nipote', 'dziadek|wnuk', 'avô|neto', 'дід|онук'],
    [3, 0, 'Urgroßvater|Urenkel', 'arrière-grand-père|arrière-petit-fils', 'bisnonno|pronipote', 'pradziadek|prawnuk', 'bisavô|bisneto', 'прадід|правнук'],
    [2, 1, 'Onkel|Neffe', 'oncle|neveu', 'zio|nipote', 'wuj|bratanek', 'tio|sobrinho', 'дядько|племінник'],
    [3, 1, 'Großonkel|Großneffe', 'grand-oncle|petit-neveu', 'prozio|pronipote', 'brat dziadka|wnuk brata', 'tio-avô|sobrinho-neto', 'двоюрідний дід|онучатий племінник'],
    [3, 2, 'Onkel 2. Grades|Neffe 2. Grades', 'oncle à la mode de Bretagne|neveu à la mode de Bretagne', 'cugino del padre|figlio del cugino', 'kuzyn ojca|syn kuzyna', 'primo do pai|filho do primo', 'двоюрідний дядько|двоюрідний племінник'],
    [4, 4, 'Cousin 3. Grades|Cousin 3. Grades', 'cousin au 3e degré|cousin au 3e degré', 'cugino di terzo grado|cugino di terzo grado', 'kuzyn trzeciego stopnia|kuzyn trzeciego stopnia', 'primo de terceiro grau|primo de terceiro grau', 'чотириюрідний брат|чотириюрідний брат'],
  ]
  it.each(COUNTERPARTS)('%i up, %i down and back', (up, down, ...words) => {
    expect(SIX.map((lang) => [[up, down], [down, up]].map(([u, d]) => KINSHIP_WORDS[lang]!.blood(u, d, 'M', false, undefined, Array<Sex>(u + d + 1).fill('M'))).join('|'))).toEqual(words)
  })
})
