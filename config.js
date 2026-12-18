module.exports = {
  brandName: 'ComboHub.pl',
  bannerFile: 'baner.jpg',
  logoFile: 'logo.jpg',
  ticketCloseDelayMs: 5000,

  guildId: process.env.GUILD_ID || 'WKLEJ_ID_SERWERA_COMBOHUB',
  timezone: 'Europe/Warsaw',

  channels: {
    welcome: '1583119952901050448',
    verification: '1583120012497912000',
    results: '1583120853787345018',
    createTicket: '1583133767160299693',

    helpCategory: '1583133955060928654',
    helpRooms: [
      '1583135002013601842',
      '1583202653658288169',
      '1583202678585036991',
      '1583202695181893835',
      '1583202720649580635'
    ],

    createTicketCategory: '1583133545843392572',
    logsCategory: '1583251290811670548',
    generalLogs: '1583251536690286673',
    ticketLogs: '1583251602675073176',

    statsCategory: '1583252768339271818',
    topsCategory: '1583253145096822784',
    topsChannel: '1583253531371249774'
  },

  roles: {
    player: '1583159953537892434',
    ticketAccess: '1583125382993940512',
    ticketStar: '1583220498597154986',
    staffIds: [
      '1583122261450432685', // CEO
      '1583122808677081200', // VCEO
      '1583234579479789588', // Opiekun serwera
      '1583128252225036368', // Discord developer
      '1583123252023267518', // Headadmin
      '1583123869722742794', // Admin
      '1583124264511340714', // Junior admin
      '1583125547188359268', // Moderator
      '1583125830278844476', // Junior moderator
      '1583125949220651168', // Helper
      '1583126112198721586', // Testhelper
      '1583125382993940512', // Ticket Access
      '1583220498597154986'  // ticket*
    ],
    moderationBypassIds: [
      '1583122261450432685',
      '1583122808677081200',
      '1583234579479789588',
      '1583128252225036368',
      '1583123252023267518',
      '1583123869722742794'
    ]
  },

  scoring: {
    ticketMessagePoints: 4,      // +4 pkt (reset w niedzielę 00:00)
    ticketClosePoints: 10,       // +10 pkt (reset w niedzielę 00:00)
    ticketMessagePercent: 2,     // +2% (reset codziennie 00:00)
    ticketClosePercent: 6,       // +6% (reset codziennie 00:00)
    dailyPercentTarget: 100,     // 100% = zielony, <100% = czerwony
    historyDaysToKeep: 7
  },

  moderation: {
    blockLinks: true,
    badWordMuteMinutes: 5,       // 5 min za przekleństwa
    linkMuteMinutes: 60,         // 1h za linki / domeny / zaproszenia
    warnDeleteMs: 5000,
    blockedDomains: [
      'com.pl', 'net.pl', 'org.pl', 'info.pl', 'biz.pl', 'edu.pl', 'gov.pl', 'mil.pl',
      'waw.pl', 'warszawa.pl', 'krakow.pl', 'wroclaw.pl', 'poznan.pl', 'gdansk.pl',
      'gdynia.pl', 'sopot.pl', 'szczecin.pl', 'lodz.pl', 'katowice.pl', 'slask.pl',
      'lublin.pl', 'bialystok.pl', 'bydgoszcz.pl', 'torun.pl', 'rzeszow.pl', 'olsztyn.pl',
      'kielce.pl', 'opole.pl', 'zielonagora.pl', 'gorzow.pl', 'czestochowa.pl', 'radom.pl',
      'bielsko.pl', 'tychy.pl', 'gliwice.pl', 'rybnik.pl', 'zakopane.pl', 'mazury.pl',
      'bieszczady.pl', 'pomorze.pl', 'malopolska.pl', 'wielkopolska.pl', 'podhale.pl',
      'co.uk',
      'com', 'net', 'org', 'info', 'biz', 'name', 'pro', 'mobi', 'tel', 'asia', 'eu',
      'edu', 'gov', 'mil', 'int', 'aero', 'coop', 'museum', 'jobs', 'travel', 'cat',
      'post', 'xxx', 'xyz', 'online', 'shop', 'store', 'site', 'tech', 'app', 'dev',
      'io', 'ai', 'co', 'me', 'tv', 'cc', 'cloud', 'blog', 'news', 'media', 'live',
      'studio', 'design', 'art', 'digital', 'club', 'vip', 'top', 'fun', 'space',
      'world', 'life', 'today', 'one', 'link', 'click', 'page', 'wiki', 'academy',
      'agency', 'company', 'center', 'solutions', 'services', 'systems', 'network',
      'group', 'team', 'global', 'international', 'market', 'finance', 'money', 'bank',
      'insure', 'law', 'health', 'care', 'fit', 'sport', 'game', 'games', 'gg', 'bet',
      'casino', 'music', 'film', 'video', 'photo', 'fashion', 'style', 'beauty', 'food',
      'coffee', 'restaurant', 'hotel', 'tours', 'auto', 'car', 'cars', 'home', 'house',
      'immo', 'realty', 'estate', 'build', 'works', 'tools', 'expert', 'guru', 'ninja',
      'rocks', 'cool', 'best', 'plus', 'free', 'sale', 'deals', 'discount', 'promo',
      'eco', 'green', 'pl', 'de', 'uk', 'fr', 'it', 'es', 'nl', 'be', 'ch', 'at', 'se',
      'no', 'dk', 'fi', 'is', 'ie', 'pt', 'gr', 'cz', 'sk', 'hu', 'ro', 'bg', 'hr', 'si',
      'rs', 'ba', 'mk', 'al', 'ua', 'by', 'lt', 'lv', 'ee', 'md', 'ru', 'tr', 'cy', 'mt',
      'lu', 'li', 'mc', 'ad', 'sm', 'va', 'us', 'ca', 'mx', 'br', 'ar', 'cl', 'pe', 've',
      'au', 'nz', 'jp', 'cn', 'kr', 'in', 'tw', 'hk', 'sg', 'my', 'th', 'vn', 'id', 'ph',
      'pk', 'bd', 'il', 'ae', 'sa', 'qa', 'kw', 'eg', 'za', 'ng', 'ke', 'ma', 'tn', 'to',
      'fm', 'ws', 'nu', 'tk', 'pw'
    ],
    bannedWords: [
      'niger', 'nigger', 'nigga', 'zjeb', 'kutas', 'penis',
      'kurw', 'kurwie', 'kurwo', 'kurewk', 'japierdol', 'ja pierdol',
      'pierdol', 'jeb', 'jebac', 'jebać', 'jebany', 'jebana', 'jebane',
      'cwel', 'szmat', 'szmato', 'szmacie', 'gown', 'gówno', 'gowno',
      'pizd', 'pizde', 'pizdo', 'dup', 'dupe', 'dupa', 'dupy', 'dupie',
      'cip', 'cipe', 'cipo', 'suk', 'suko', 'suka', 'suki', 'suce',
      'spierdal', 'pojeb', 'wyjeb', 'dojeb', 'najeb', 'odjeb', 'rozjeb', 'ujeb', 'wkurw',
      'dziwk', 'skurw', 'sucz', 'fiut', 'pedal', 'ciot', 'debil', 'idiota', 'kretyn',
      'bzdur', 'szamb', 'sracz', 'zasran', 'obsran', 'zesran', 'chuj', 'chuju', 'chujem',
      'dick', 'cock', 'fuck', 'fucking', 'fucker', 'motherfucker', 'mf',
      'shit', 'shitty', 'bullshit', 'dipshit', 'bitch', 'bitches', 'ass', 'asshole',
      'bastard', 'pussy', 'cunt', 'whore', 'slut', 'wanker', 'twat', 'bollocks',
      'prick', 'douche', 'douchebag', 'retard', 'fag', 'faggot', 'cocksucker'
    ]
  },

  ticketCategories: [
    { id: 'niesluszny-ban', label: 'ComboHub.pl | Niesłuszny ban', categoryId: '1583228919316746271', fields: ['nick', 'sytuacja'] },
    { id: 'zglos-gracza', label: 'ComboHub.pl | Zgłoś gracza', categoryId: '1583229693434273952', fields: ['nick', 'dowod', 'sytuacja'] },
    { id: 'backup', label: 'ComboHub.pl | Backup', categoryId: '1583229749432684574', fields: ['nick', 'klip', 'sytuacja'] },
    { id: 'haslo', label: 'ComboHub.pl | Problem z hasłem', categoryId: '1583229826309820547', fields: ['nick', 'premium'] },
    { id: 'platnosc', label: 'ComboHub.pl | Problem z płatnością', categoryId: '1583229903774552246', fields: ['nick', 'sytuacja'] },
    { id: 'pytanie-blad', label: 'ComboHub.pl | Pytanie/Błąd', categoryId: '1583229933235216464', fields: ['nick', 'sytuacja'] },
    { id: 'inne', label: 'ComboHub.pl | Inne', categoryId: '1583229994254082079', fields: ['nick', 'sytuacja'] }
  ]
};