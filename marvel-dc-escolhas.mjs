// Quem entra nas franquias Marvel e DC, escolhido à mão a partir da lista de aparições das wikis (o marvel-dc.mjs lê
// daqui e busca o resto nas páginas). O corte por aparições sozinho não serve: no topo estão a Mary Jane, o J. Jonah
// Jameson, a Lois Lane e o Comissário Gordon, e o nome que a wiki mostra é o mais recente (o Fera é "Chairman", o Rei do
// Crime é "White King"). Por isso cada linha diz o nome da carta e a página.
//
// Formato: "Nome na carta = Página", separados por ";" (as quebras de linha são só pra organizar).
//   - Marvel: a página sem "(Earth-...)" é a do universo principal, "(Earth-616)".
//   - DC: o nome da pessoa sem o universo ("Bruce Wayne"), porque ela tem uma página por continuidade (New Earth, Prime
//     Earth, Earth-One...): todas viram um personagem só. "+" junta nomes diferentes da mesma identidade (a Mulher-
//     Maravilha é "Diana of Themyscira" ou "Diana of Paradise Island", conforme a época). Com "(universo)", só aquela página.
//   - "@H", "@V" e "@A" no fim: herói, vilão e anti-herói decididos à mão. Sem isso, vale o que a fonte diz: na DC, o
//     campo Alignment; na Marvel, que não tem esse campo, o conjunto comic-characters do FiveThirtyEight (tirado da
//     mesma wiki em 2014). Nos dois, "Neutral" vira anti-herói.
// Nome repetido: o mais associado fica só com o codinome (Spider-Man, Batman); os outros levam a identidade entre
// parênteses. Sem um mais associado (Ant-Man, Blue Beetle), todos levam.

const tabela = txt => txt.split(/[;\n]/).map(l => l.trim()).filter(l => l && !l.startsWith('//')).map(l => {
  const m = /^(.+?) = (.+?)(?: @([HVA]))?$/.exec(l);
  if (!m) throw new Error(`linha inválida: ${l}`);
  return { nome: m[1], paginas: m[2].split(' + '), lado: m[3] && { H: 'Herói', V: 'Vilão', A: 'Anti-herói' }[m[3]] };
});

export const MARVEL = tabela(`
// Vingadores e arredores
Captain America = Steven Rogers; Iron Man = Anthony Stark @H; Thor = Thor Odinson @H; Hulk = Bruce Banner; Black Widow = Natalia Romanova @H
Hawkeye = Clinton Barton @H; Hawkeye (Kate Bishop) = Katherine Bishop; Scarlet Witch = Wanda Maximoff @H; Quicksilver = Pietro Maximoff
Vision = Vision; Captain Marvel = Carol Danvers; Captain Marvel (Mar-Vell) = Mar-Vell; Ms. Marvel = Kamala Khan
Ant-Man (Hank Pym) = Henry Pym; Ant-Man (Scott Lang) = Scott Lang @H; Wasp = Janet Van Dyne
Black Panther = T'Challa; Shuri = Shuri; Falcon = Samuel Wilson; Winter Soldier = James Buchanan Barnes; War Machine = James Rhodes @H
She-Hulk = Jennifer Walters; Hercules = Hercules Panhellenios; Wonder Man = Simon Williams; Photon = Monica Rambeau
Black Knight = Dane Whitman; Mockingbird = Barbara Morse; Tigra = Greer Nelson; Sersi = Sersi; Mantis = Mantis (Brandt)
Starfox = Eros
Echo = Maya Lopez; Sentry = Robert Reynolds @H; Blue Marvel = Adam Brashear
Squirrel Girl = Doreen Green; America Chavez = America Chavez @H; Ironheart = Riri Williams @H
Viv Vision = Vivian Vision @H; Stature = Cassandra Lang; Wiccan = William Kaplan; Hulkling = Theodore Altman; Patriot = Elijah Bradley; Speed = Thomas Shepherd
Marvel Boy = Noh-Varr (Earth-200080) @H; Agent 13 = Sharon Carter; Nick Fury = Nicholas Fury @H; Quake = Daisy Johnson
Amadeus Cho = Amadeus Cho; Rescue = Virginia Potts; Doc Samson = Leonard Samson; Korg = Korg
U.S. Agent = Jonathan Walker @A; Red Hulk = Thaddeus Ross @A; Namor = Namor McKenzie @A
Okoye = Okoye; Red Guardian = Alexei Shostakov @H
White Tiger = Ava Ayala; Yelena Belova = Yelena Belova @A; Jeff the Land Shark = Jeffrey (Land Shark) @H; Lockjaw = Lockjaw
// Asgard e os deuses
Loki = Loki Laufeyson @V; Thor (Jane Foster) = Jane Foster; Sif = Sif; Valkyrie = Brunnhilde; Heimdall = Heimdall
Beta Ray Bill = Beta Ray Bill; Angela = Aldrif Odinsdottir @A; Ares = Ares @A
Hela = Hela; Enchantress = Amora; Executioner = Skurge; Surtur = Surtur; Malekith = Malekith; Gorr = Gorr (Earth-616) @V
// Quarteto Fantástico e Inumanos
Mister Fantastic = Reed Richards; Invisible Woman = Susan Storm; Human Torch = Jonathan Storm; Human Torch (Jim Hammond) = Jim Hammond; Thing = Benjamin Grimm
Doctor Doom = Victor von Doom; Galactus = Galan @V; Silver Surfer = Norrin Radd; Crystal = Crystalia Amaquelin; Medusa = Medusalith Amaquelin; Black Bolt = Blackagar Boltagon
Karnak = Karnak Mander-Azur; Gorgon = Gorgon Petragon; Triton = Triton; Maximus = Maximus Boltagon @V; Super-Skrull = Kl'rt @V; Annihilus = Annihilus @V
Mole Man = Harvey Elder; Wizard = Bentley Wittman @V; Klaw = Ulysses Klaw
Maker = Reed Richards (Earth-1610) @V; Molecule Man = Owen Reece @V
// Homem-Aranha
Spider-Man = Peter Parker; Spider-Man (Miles Morales) = Miles Morales (Earth-1610) @H; Spider-Gwen = Gwendolyn Stacy (Earth-65) @H; Spider-Woman = Jessica Drew; Silk = Cindy Moon
Spider-Man 2099 = Miguel O'Hara (Earth-928) @H; Spider-Man Noir = Peter Parker (Earth-90214) @H; Spider-Punk = Hobart Brown (Earth-138) @H; Spider-Ham = Peter Porker (Earth-8311) @H
Spider-Man India = Pavitr Prabhakar (Earth-50101) @H; Peni Parker = Peni Parker (Earth-14512) @H; Spider-Girl = May Parker (Earth-982) @H; Spider-Boy = Bailey Briggs @H; Araña = Aña Corazón
Scarlet Spider (Ben Reilly) = Benjamin Reilly; Scarlet Spider (Kaine Parker) = Kaine Parker; Spider-Woman (Julia Carpenter) = Julia Carpenter; Madame Web = Cassandra Webb @H
Venom = Edward Brock @A; Agent Venom = Eugene Thompson; Toxin = Patrick Mulligan (Earth-616); Black Cat = Felicia Hardy @A; Silver Sable = Silvija Sablinova @A; Morbius = Michael Morbius @A
Prowler = Hobart Brown (Earth-616); Green Goblin = Norman Osborn @V; Green Goblin (Harry Osborn) = Harold Osborn @V; Doctor Octopus = Otto Octavius @V; Carnage = Cletus Kasady
Lizard = Curtis Connors @V; Sandman = William Baker @V; Rhino = Aleksei Sytsevich; Vulture = Adrian Toomes; Electro = Maxwell Dillon; Mysterio = Quentin Beck; Kraven the Hunter = Sergei Kravinoff
Scorpion = MacDonald Gargan; Shocker = Herman Schultz; Hobgoblin = Roderick Kingsley; Chameleon = Dmitri Smerdyakov; Hydro-Man = Morris Bench; Tombstone = Alonzo Lincoln
Jackal = Miles Warren; Morlun = Morlun (Earth-001) @V; Mister Negative = Mister Negative; Spot = Johnathon Ohnn
Beetle = Janice Lincoln @V; Knull = Knull @V; Stilt-Man = Wilbur Day
// Demolidor, Justiceiro e os heróis das ruas
Daredevil = Matthew Murdock; Elektra = Elektra Natchios @A; Punisher = Francis Castle; Kingpin = Wilson Fisk; Bullseye = Bullseye (Lester); Typhoid Mary = Mary Walker; Owl = Leland Owlsley
Jigsaw = William Russo; Luke Cage = Lucas Cage; Iron Fist = Daniel Rand; Jessica Jones = Jessica Jones; Misty Knight = Mercedes Knight; Colleen Wing = Colleen Wing
Shang-Chi = Zheng Shang-Chi; Moon Knight = Marc Spector; Cloak = Tyrone Johnson; Dagger = Tandy Bowen; Hellcat = Patricia Walker; Purple Man = Zebediah Killgrave @V
Night Thrasher = Dwayne Taylor; Speedball = Robert Baldwin; Firestar = Angelica Jones; Nova = Richard Rider; Nova (Sam Alexander) = Samuel Alexander
Darkhawk = Christopher Powell; Taskmaster = Anthony Masters @V; Hood = Parker Robbins; Hit-Monkey = Hit-Monkey @A
Nico Minoru = Nico Minoru; Karolina Dean = Karolina Dean; Chase Stein = Chase Stein; Molly Hayes = Molly Hayes; Gertrude Yorkes = Gertrude Yorkes
Moon Girl = Lunella Lafayette @H; Devil Dinosaur = Devil Dinosaur (Earth-78411) @H; Gwenpool = Gwendolyn Poole (Earth-TRN565) @A; Howard the Duck = Howard Duckson (Earth-47920) @H; Ka-Zar = Kevin Plunder; Shanna the She-Devil = Shanna O'Hara
// Magia e terror
Doctor Strange = Stephen Strange; Wong = Wong; Clea = Clea; Ancient One = Yao; Brother Voodoo = Jericho Drumm; Agatha Harkness = Agatha Harkness; Ghost Rider = Johnathon Blaze @A
Ghost Rider (Danny Ketch) = Daniel Ketch @A; Ghost Rider (Robbie Reyes) = Roberto Reyes @A; Blade = Eric Brooks; Werewolf by Night = Jack Russell; Man-Thing = Theodore Sallis; Elsa Bloodstone = Elsa Bloodstone
Hellstorm = Daimon Hellstrom; Nighthawk = Kyle Richmond; Dormammu = Dormammu; Baron Mordo = Karl Mordo; Mephisto = Mephisto; Nightmare = Nightmare
Dracula = Vlad Dracula; Blackheart = Blackheart; Morgan le Fay = Morgan Le Fay
// Espaço
Star-Lord = Peter Quill; Gamora = Gamora Zen Whoberi Ben Titan (Earth-7528) @H; Rocket Raccoon = Rocket Raccoon @H; Groot = Groot; Drax the Destroyer = Arthur Douglas; Nebula = Nebula @A
Adam Warlock = Adam Warlock; Yondu = Yondu Udonta (Earth-691) @H; Cosmo = Cosmo
Thanos = Thanos @V; Ronan the Accuser = Ronan @V; Collector = Taneleer Tivan @V; Grandmaster = En Dwi Gast; Ego the Living Planet = Egros @V; High Evolutionary = Herbert Wyndham @V; Beyonder = Beyonder @V
Kang the Conqueror = Nathaniel Richards (Kang) (Earth-6311) @V; Corvus Glaive = Corvus Glaive @V; Proxima Midnight = Proxima Midnight; Ebony Maw = Ebony Maw @V; Black Dwarf = Black Dwarf @V
Gladiator = Kallark @H; Cosmic Ghost Rider = Francis Castle (Earth-TRN666) @A; Ikaris = Ikaris; Thena = Thena; Makkari = Makkari; Gilgamesh = Gilgamesh; Druig = Druig @V
// Vilões dos Vingadores, do Capitão América, do Homem de Ferro, do Hulk e do Pantera Negra
Ultron = Ultron; Red Skull = Johann Shmidt; Baron Zemo = Helmut Zemo; Crossbones = Brock Rumlow; Arnim Zola = Arnim Zola; Baron Strucker = Wolfgang von Strucker
Viper = Ophelia Sarkissian; Batroc the Leaper = Georges Batroc; MODOK = George Tarleton; Absorbing Man = Carl Creel; Titania = Mary MacPherran
Moonstone = Karla Sofen @V; Songbird = Melissa Gold; Mister Hyde = Calvin Zabo
Attuma = Attuma; Graviton = Franklin Hall; Ghost = Ghost @V; Mandarin = Mandarin; Iron Monger = Obadiah Stane @V; Justin Hammer = Justin Hammer @V; Whiplash = Marco Scarlotti
Crimson Dynamo = Dimitri Bukharin @V; Madame Masque = Whitney Frost; Fin Fang Foom = Fin Fang Foom; Leader = Samuel Sterns
Abomination = Emil Blonsky; Killmonger = Erik Killmonger @V; Man-Ape = M'Baku @V
// X-Men e mutantes
Wolverine = James Howlett; Cyclops = Scott Summers @H; Jean Grey = Jean Grey; Storm = Ororo Munroe; Beast = Henry McCoy @H; Iceman = Robert Drake; Archangel = Warren Worthington III; Professor X = Charles Xavier
Nightcrawler = Kurt Wagner; Colossus = Piotr Rasputin; Shadowcat = Katherine Pryde; Rogue = Anna Marie LeBeau; Gambit = Remy LeBeau; Emma Frost = Emma Frost; Magneto = Max Eisenhardt @V; Mystique = Raven Darkhölme
Psylocke (Kwannon) = Kwannon; Psylocke (Betsy Braddock) = Elizabeth Braddock @H; Captain Britain = Brian Braddock; Havok = Alexander Summers; Polaris = Lorna Dane; Bishop = Lucas Bishop (Earth-1191) @H
Jubilee = Jubilation Lee; Dazzler = Alison Blaire; Forge = Forge; Banshee = Sean Cassidy @H; Siryn = Theresa Cassidy; Sunfire = Shiro Yoshida; Longshot = Longshot (Mojoverse) @H; Rachel Summers = Rachel Summers (Earth-811) @H
Cable = Nathan Summers; Deadpool = Wade Wilson; Domino = Neena Thurman; X-23 = Laura Kinney; Daken = Akihiro; Fantomex = Charlie Cluster-7; Cannonball = Samuel Guthrie; Sunspot = Roberto Da Costa; Magik = Illyana Rasputina @H
Mirage = Danielle Moonstar; Wolfsbane = Rahne Sinclair; Cypher = Douglas Ramsey; Warlock (New Mutants) = Warlock; Warpath = James Proudstar; Boom-Boom = Tabitha Smith
Rictor = Julio Richter; Multiple Man = James Madrox; M = Monet St. Croix
X-Man = Nathaniel Grey (Earth-295) @H; Blink = Clarice Ferguson (Earth-295) @H; Morph = Kevin Sidney (Earth-1081) @H
Legion = David Haller; Hope Summers = Hope Summers; Kid Omega = Quintavius Quire; Pixie = Megan Gwynn; Armor = Hisako Ichiki
Dust = Sooraya Qadir; Doop = Doop; Lockheed = Lockheed; Corsair = Christopher Summers
Northstar = Jean-Paul Beaubier; Guardian = James Hudson; Sasquatch = Walter Langkowski; Puck = Eugene Judd
Sabretooth = Victor Creed; Juggernaut = Cain Marko @V; Apocalypse = En Sabah Nur; Mister Sinister = Nathaniel Essex (Mister Sinister); Sebastian Shaw = Sebastian Shaw @V; Toad = Mortimer Toynbee @V; Blob = Frederick Dukes; Pyro = St. John Allerdyce @V
Avalanche = Dominikos Petrakis @V; Lady Deathstrike = Yuriko Oyama; Silver Samurai = Kenuichio Harada @V; Omega Red = Arkady Rossovich
Madelyne Pryor = Madelyne Pryor; Spiral = Rita Wayword @V; Mojo = Mojo (Mojoverse) @V; Arcade = Arcade; Shadow King = Shadow King (Multiverse)
Sauron = Karl Lykos; Bastion = Sebastion Gilberti; Nimrod = Nimrod (Earth-811) @V; Cassandra Nova = Cassandra Nova Xavier @V
Vulcan = Gabriel Summers @V; Azazel = Azazel (Earth-616) @V; William Stryker = William Stryker @V
`);

export const DC = tabela(`
// Família Batman
Batman = Bruce Wayne; Nightwing = Richard Grayson; Robin (Tim Drake) = Timothy Drake; Robin (Damian Wayne) = Damian Wayne @H; Red Hood = Jason Todd @A; Batgirl = Barbara Gordon; Batgirl (Cassandra Cain) = Cassandra Cain
Spoiler = Stephanie Brown; Batwoman = Katherine Kane; Huntress = Helena Bertinelli; Huntress (Helena Wayne) = Helena Wayne; Signal = Duke Thomas; Azrael = Jean-Paul Valley; Batwing = Lucas Fox; Catwoman = Selina Kyle @A
Batman Beyond = Terrence McGinnis; Ghost-Maker = Minhkhoa Khan; Ace the Bat-Hound = Ace the Bat-Hound @H; Bat-Mite = Bat-Mite; Man-Bat = Kirk Langstrom @A; Anarky = Lonnie Machin; Phantasm = Andrea Beaumont (DCAU) @A
// Vilões do Batman
Joker = Joker; Harley Quinn = Harleen Quinzel @A; Two-Face = Harvey Dent; Penguin = Oswald Cobblepot; Riddler = Edward Nygma + Edward Nashton + Edward Nigma @V; Poison Ivy = Pamela Isley @A; Scarecrow = Jonathan Crane; Bane = Bane
Mister Freeze = Victor Fries; Ra's al Ghul = Ra's al Ghul; Talia al Ghul = Talia al Ghul; Killer Croc = Waylon Jones @V; Clayface = Basil Karlo @V; Mad Hatter = Jervis Tetch; Black Mask = Roman Sionis; Hush = Thomas Elliot
Victor Zsasz = Victor Zsasz; Ventriloquist = Arnold Wesker; Hugo Strange = Hugo Strange; Firefly = Garfield Lynns @V; Killer Moth = Drury Walker; Professor Pyg = Lazlo Valentin; Lady Shiva = Sandra Wu-San; Punchline = Alexis Kaye
Calendar Man = Julian Day; Ratcatcher = Otis Flannegan; KGBeast = Anatoli Knyazev; Kite Man = Charles Brown @V; The Batman Who Laughs = Bruce Wayne (Earth -22); Solomon Grundy = Cyrus Gold
// Superman
Superman = Kal-El + Kal-L; Superman (Jon Kent) = Jonathan Samuel Kent; Supergirl = Kara Zor-El; Power Girl = Kara Zor-L; Superboy = Kon-El + Kon-El II; Steel = John Henry Irons; Steel (Natasha Irons) = Natasha Irons; Krypto = Krypto
Streaky = Streaky; Super-Man (Kong Kenan) = Kong Kenan; Guardian = James Harper clone + James Harper; Lex Luthor = Alexander Luthor + Alexis Luthor + Lex Luthor + Alexei Luthor @V; Brainiac = Vril Dox + Vril Dox I + Brainiac
General Zod = Dru-Zod @V; Doomsday = Doomsday; Bizarro = Bizarro + Bizarro II @V; Metallo = John Corben; Parasite = Rudolph Jones; Cyborg Superman = Henry Henshaw; Mister Mxyzptlk = Mister Mxyzptlk @V; Toyman = Winslow Schott @V
Mongul = Mongul + Mongul I; Livewire = Leslie Willis; Silver Banshee = Siobhan McDougal + Siobhan Smythe @V; Superboy-Prime = Kal-El (Earth-Prime) @V; Eradicator = Eradicator; Maxima = Maxima; Lobo = Lobo + Lobo II @A; Manchester Black = Manchester Black @V
// Mulher-Maravilha e Aquaman
Wonder Woman = Diana of Themyscira + Diana of Paradise Island; Donna Troy = Donna Troy; Wonder Girl = Cassandra Sandsmark; Wonder Girl (Yara Flor) = Yara Flor; Artemis = Artemis of Bana-Mighdall @H; Nubia = Nubia
Cheetah = Barbara Minerva @V; Ares = Ares @V; Circe = Circe; Giganta = Doris Zuel; Doctor Psycho = Edgar Cizko; Aquaman = Arthur Curry + Orin + Aquaman; Mera = Mera; Tempest = Garth; Aqualad = Jackson Hyde + Kaldur'ahm; Aquagirl = Tula
Black Manta = David Hyde + Black Manta; Ocean Master = Orm Marius @V; King Shark = Nanaue @V
// Flash
Flash = Barry Allen; Flash (Wally West) = Wally West; Flash (Jay Garrick) = Jason Garrick; Impulse = Bart Allen; Kid Flash = Wallace Daniel West; Jesse Quick = Jesse Chambers; Max Mercury = Max Mercury
Reverse-Flash = Eobard Thawne; Zoom = Hunter Zolomon; Captain Cold = Leonard Snart @V; Heat Wave = Mick Rory @V; Mirror Master = Samuel Scudder @V; Captain Boomerang = George Harkness @V; Weather Wizard = Mark Mardon + Marco Mardon
Trickster = Giovanni Giuseppe @V; Golden Glider = Lisa Snart @V; Gorilla Grodd = Gorilla Grodd + Grodd II; Pied Piper = Hartley Rathaway; Abra Kadabra = Citizen Abra; Godspeed = August Heart @V
// Lanternas
Green Lantern = Hal Jordan; Green Lantern (John Stewart) = John Stewart; Green Lantern (Kyle Rayner) = Kyle Rayner; Green Lantern (Guy Gardner) = Guy Gardner; Green Lantern (Alan Scott) = Alan Scott
Green Lantern (Jessica Cruz) = Jessica Cruz; Green Lantern (Simon Baz) = Simon Baz; Green Lantern (Sojourner Mullein) = Sojourner Mullein; Green Lantern (Abin Sur) = Abin Sur; Kilowog = Kilowog; Arisia = Arisia Rrab; Mogo = Mogo; Katma Tui = Katma Tui; Ganthet = Ganthet
Sinestro = Thaal Sinestro @V; Star Sapphire = Carol Ferris; Atrocitus = Atros; Larfleeze = Larfleeze @V; Saint Walker = Bro'Dee Walker; Dex-Starr = Dex-Starr @V; Black Hand = William Hand; Parallax = Parallax; Arkillo = Arkillo @V
// Arqueiro Verde, Canário Negro, Aves de Rapina e Esquadrão Suicida
Green Arrow = Oliver Queen; Green Arrow (Connor Hawke) = Connor Hawke; Arsenal = Roy Harper; Red Arrow = Emiko Queen; Black Canary = Dinah Laurel Lance + Dinah Drake; White Canary = Sara Lance; Count Vertigo = Werner Vertigo @V
Deathstroke = Slade Wilson @V; Deadshot = Floyd Lawton @V; Amanda Waller = Amanda Waller @A; Rick Flag = Richard Flag, Jr.; Bronze Tiger = Benjamin Turner @H; Enchantress = June Moone + Enchantress @A; Katana = Tatsu Yamashiro + Tatsu Toro
Peacemaker = Christopher Smith @A; El Diablo = Chato Santana; Catman = Thomas Blake; Vigilante = Adrian Chase @A; Cheshire = Jade Nguyen
// Liga da Justiça, Sociedade da Justiça e vizinhança
Martian Manhunter = J'onn J'onzz; Cyborg = Victor Stone; Shazam = Billy Batson; Mary Marvel = Mary Batson + Mary Bromfield; Captain Marvel Jr. = Frederick Freeman; Black Adam = Teth-Adam @A; Doctor Sivana = Thaddeus Sivana + Thaddeus Sivana, Sr.
Atom = Raymond Palmer; Atom (Ryan Choi) = Ryan Choi; Atom (Al Pratt) = Albert Pratt; Hawkman = Carter Hall + Katar Hol; Hawkgirl = Kendra Saunders + Shiera Sanders; Hawkwoman = Shayera Thal + Shayera Hol; Zatanna = Zatanna Zatara
Red Tornado = Red Tornado; Elongated Man = Ralph Dibny; Plastic Man = Patrick O'Brian + Eel O'Brian; Firestorm = Ronald Raymond; Firestorm (Jason Rusch) = Jason Rusch; Black Lightning = Jefferson Pierce; Captain Atom = Nathaniel Adam; Metamorpho = Rex Mason
Booster Gold = Michael Carter; Blue Beetle (Ted Kord) = Theodore Kord; Blue Beetle (Jaime Reyes) = Jaime Reyes; Question = Victor Sage + Charles Victor Szasz; Question (Renee Montoya) = Renee Montoya; Vixen = Mari McCabe; Fire = Beatriz da Costa; Ice = Tora Olafsdotter
Vibe = Paco Ramone + Francisco Ramon; Gypsy = Cynthia Reynolds; Doctor Light = Kimiyo Hoshi; Animal Man = Bernhard Baker; Adam Strange = Adam Strange; Ambush Bug = Irwin Schwab; Rocket Red = Dmitri Pushkin; Naomi = Naomi McDuffie
Doctor Fate = Kent Nelson; Doctor Fate (Khalid Nassour) = Khalid Nassour; Wildcat = Ted Grant; Hourman = Rex Tyler; Sandman = Wesley Dodds; Doctor Mid-Nite = Charles McNider; Starman = Jack Knight
Mister Terrific = Michael Holt; Stargirl = Courtney Whitmore; Atom Smasher = Albert Rothstein; Jade = Jennifer-Lynn Hayden; Obsidian = Todd Rice
Uncle Sam = Uncle Sam; Phantom Lady = Sandra Knight; Blackhawk = Bartholomew Hawk + Blackhawk + Janos Prohaska
Spectre = Aztar + James Corrigan @H; Shade = Richard Swift; Zan = Zan; Jayna = Jayna; Captain Carrot = Rodney Rabbit (Earth 26) + Rodney Rabbit (Earth-C); Detective Chimp = Bobo T. Chimpanzee
// Titãs, Justiça Jovem, Patrulha do Destino e Renegados
Starfire = Koriand'r; Raven = Raven + Rachel Roth; Beast Boy = Garfield Logan; Terra = Tara Markov @V; Jericho = Joseph Wilson @H; Ravager = Rose Wilson; Miss Martian = M'gann M'orzz; Bumblebee = Karen Beecher
Hawk = Henry Hall; Dove = Dawn Granger; Static = Virgil Hawkins; Arrowette = Cissie King-Jones; Tigress = Artemis Crock (Earth-16) @H; Crush = Xiomara Rojas; Blackfire = Komand'r @V
Trigon = Trigon; Brother Blood = Sebastian Blood VIII + Sebastian Blood; Jinx = Jinx; Gizmo = Mikron O'Jeneus; Mammoth = Baran Flinders; Robotman = Clifford Steele; Elasti-Girl = Rita Farr; Negative Man = Lawrence Trainor; Brain = Brain; Monsieur Mallah = Mallah
Geo-Force = Brion Markov; Halo = Gabrielle Doe; Thunder = Anissa Pierce
// Magia, terror e Vertigo
John Constantine = John Constantine @A; Swamp Thing = Alec Holland + Swamp Thing; Etrigan the Demon = Etrigan; Deadman = Boston Brand; Phantom Stranger = Phantom Stranger @H; Madame Xanadu = Nimue Inwudu; Blue Devil = Daniel Cassidy; Ragman = Rory Regan
Frankenstein = Frankenstein; Klarion = Klarion Bleak @V; Creeper = Jack Ryder; Lucifer Morningstar = Lucifer Morningstar @A; Felix Faust = Felix Faust; Morgaine le Fey = Morgaine le Fey; Gentleman Ghost = James Craddock; Floronic Man = Jason Woodrue
Eclipso = Eclipso; Neron = Neron
// Legião dos Super-Heróis
Brainiac 5 = Querl Dox; Saturn Girl = Imra Ardeen; Cosmic Boy = Rokk Krinn; Lightning Lad = Garth Ranzz; Mon-El = Lar Gand; Chameleon Boy = Reep Daggle; Ultra Boy = Jo Nah; Phantom Girl = Tinya Wazzo; Triplicate Girl = Luornu Durgo
Shrinking Violet = Salu Digby; Star Boy = Thom Kallor @H; Sun Boy = Dirk Morgna; Shadow Lass = Tasmia Mallor; Colossal Boy = Gim Allon; Element Lad = Jan Arrah; Wildfire = Drake Burroughs; Timber Wolf = Brin Londo; Bouncing Boy = Charles Taine
Karate Kid = Val Armorr; Dawnstar = Dawnstar; Dream Girl = Nura Nal
// Quarto Mundo
Darkseid = Darkseid; Orion = Orion; Mister Miracle = Scott Free; Big Barda = Big Barda; Lightray = Solis @H; Metron = Metron @H; Granny Goodness = Granny Goodness; Desaad = Desaad; Kalibak = Kalibak; Steppenwolf = Steppenwolf; Lashina = Lashina
// Vilões da Liga e outros
Vandal Savage = Vandal Savage; Maxwell Lord = Maxwell Lord IV @V; Doctor Light (Arthur Light) = Arthur Light; Despero = Despero; Starro = Starro @V; Amazo = Amazo; T.O. Morrow = Thomas Oscar Morrow; Psycho-Pirate = Roger Hayden; Anti-Monitor = Anti-Monitor
Killer Frost = Louise Lincoln + Caitlin Snow (Prime Earth) @V; Black Spider = Eric Needham @V; Hector Hammond = Hector Hammond; Ultra-Humanite = Ultra-Humanite; Kobra = Jeffrey Franklin Burr; Nekron = Nekron
Owlman = Thomas Wayne, Jr. (Earth 3) @V; Ultraman = Kal-Il (Earth 3) + Ultraman (Earth-Three); Superwoman = Lois Lane (Earth 3) @V; Prometheus = Prometheus
// Fora dos super-heróis de sempre: faroeste, guerra, WildStorm e Watchmen
Jonah Hex = Jonah Hex @A; Sgt. Rock = Franklin Rock; Unknown Soldier = Unknown Soldier; Warlord = Travis Morgan; Kamandi = Kamandi; Rip Hunter = Rip Hunter; Hitman = Thomas Monaghan @A
Grifter = Cole Cash; Midnighter = Midnighter; Apollo = Apollo + Andrew Pulaski @H; Jack Hawksmoor = John Cooper Hawksmoor; Engineer = Angela Spica; Mister Majestic = Majestros
Doctor Manhattan = Jonathan Osterman (Watchmen); Rorschach = Walter Kovacs (Watchmen) @A; Ozymandias = Adrian Veidt (Watchmen) @V; Comedian = Edward Blake (Watchmen) @A; Nite Owl = Daniel Dreiberg (Watchmen); Silk Spectre = Laurel Juspeczyk (Watchmen)
`);

/**
 * Muito aparecem nas wikis e ficam de fora de propósito (o marvel-dc.mjs mostra quem passa do corte e não está nem lá em
 * cima nem aqui, pra revisar quando rodar de novo). Só o começo do nome da página, sem o universo.
 */
export const FORA = {
  marvel: [
    // civis e coadjuvantes
    'Mary Jane Watson', 'John Jonah Jameson', 'Maybelle Parker', 'Benjamin Parker', 'Joseph Robertson', 'Randolph Robertson', 'Edwin Jarvis',
    'Franklin Nelson', 'Karen Page', 'Elizabeth Brant', 'Benjamin Urich', 'Elizabeth Ross', 'Alicia Masters', 'Elizabeth Allan', 'Harold Hogan',
    'Gwendolyne Stacy', 'Moira MacTaggert', 'Marlene Alraune', 'Jean-Paul Duchamp', 'Gloria Grant', 'Anna Watson', 'Wyatt Wingfoot', 'Henry Gyrich',
    'Valerie Cooper', 'Donald Blake', 'David Lieberman', 'Glenn Talbot', 'Carlie Cooper', 'Danielle Cage', 'Stan Lee', 'Adolf Hitler', 'Benjamin Hammil',
    'Isadore Cohen', 'Dino Manelli', 'Percival Pinkerton', 'Robert Ralston', 'Samuel Sawyer', 'Gabriel Jones', 'Timothy Dugan', 'Ganke Lee', 'Marlo Chandler',
    // S.H.I.E.L.D. sem codinome
    'Maria Hill', 'Phillip Coulson', 'Jasper Sitwell', 'James Woo', 'Valentina Allegra de Fontaine', 'Nicholas Fury Jr.', 'Margaret Carter',
    // os filhos do Quarteto Fantástico e as crianças do Quarteto Futuro
    'Franklin Richards', 'Valeria Richards', 'Alexander Power', 'Julie Power', 'Katherine Power', 'Jack Power',
    // deuses e entidades cósmicas que não são herói nem vilão
    'Odin Borson', 'Freyja Freyrdottir', 'Zeus Panhellenios', 'Uatu', 'Krakoa', 'Phoenix Force', 'Death', 'Eternity', 'Zarathos', 'Karnilla', 'Supreme Intelligence',
    // o simbionte é o mesmo Venom ou Carnage; o Loki criança e as cópias de Krakoa repetem quem já está
    'Venom (Symbiote)', 'Carnage (Symbiote)', 'Loki Laufeyson (Ikol)', 'Laura Kinney (Krakoan Duplicate)', 'George Tarleton (Clone)',
    // romance, humor, faroeste e personagens de outras marcas licenciados pra Marvel
    'Millicent Collins', 'Hedy Wolfe', 'Chili Storm', 'Clicker Holbrook', 'Nancy Brown', 'Dorothy Walker', 'Howard Hanover', 'Tessie Tender', 'Robert Baxter', 'Blaine Colt', 'Matthew Masters',
    'Jonathan Clay', 'Matthew Hawk', 'Conan', 'Kull', 'Red Sonja', 'Bug (Insectivorid)', 'Steel',
    // bichos de estimação e o que não tem nome de herói
    'Zabu', 'Redwing', 'Madison Jeffries',
    // heróis e vilões de verdade, mas menos conhecidos: ficaram de fora pra lista parar em 350
    'Richard Jones', 'Volstagg', 'Hogun', 'Fandral', 'Balder Odinson', 'Thomas Raymond', 'Heather Douglas', 'Santo Vaccarro', 'Vance Astrovik', 'Guido Carosella',
    'Wendell Vaughn', 'Victor Borkowski', 'Teresia Karisik', 'Xuân Cao Mạnh', 'Paige Guthrie', 'Jeanne-Marie Beaubier', 'Namorita Prentiss', 'Abner Jenkins', 'Meggan Puceanu',
    'Phoebe Cuckoo', 'Irma Cuckoo', 'Celeste Cuckoo', 'Heather McNeil', 'Jonothon Starsmore', 'Dirk Garthwaite', 'Amara Aquilla', 'Idie Okonkwo', 'Michael Twoyoungmen',
    'John Jonah Jameson III', 'Frederick Myers', 'Robert Herman', 'Eliot Franklin (Thunderball)', 'Erik Josten', 'Julian Keller', 'Hammerhead (Joseph)', 'Eric Masterson',
  ],
  dc: [
    // civis e coadjuvantes
    'Lois Lane', 'James Gordon', 'Alfred Pennyworth', 'James Olsen', 'Perry White', 'Lana Lang', 'Jonathan Kent', 'Martha Clark', 'Harvey Bullock', 'Iris West',
    'Steven Trevor', 'Thomas Wayne', 'Martha Kane', 'Etta Candy', 'Linda Park', 'Lara Lor-Van', 'Margaret Sawyer', 'Peter Ross', 'Chloe Sullivan', 'Lucius Fox',
    'Leslie Thompkins', 'Daniel Turpin', 'Susan Dearbon', 'Joan Williams', 'Jor-El', 'Catherine Grant', 'Martin Stein', 'Niles Caulder', 'Lucy Lane', 'Adolf Hitler', 'Emil Hamilton', 'Hippolyta',
    // personagens de humor e de guerra dos anos 40 e 50 (os Blackhawks, os Easy Company)
    'Hans Hendrickson', 'Andre', 'Stanislaus', 'Charles Wilson', 'Horace Canfield', 'Harold Shapiro', 'Louis Kiyahani', 'Jeb Stuart', 'J. E. B. Stuart', 'Tom Hawk',
    // anfitriões e entidades que não são herói nem vilão
    'Cain', 'Abel', 'Zeus', 'Hera', 'Yz', 'Khaji Da', 'Izaya', 'Death', 'Dream', 'Destiny',
    // a mesma identidade de alguém que já está
    'Matrix', 'Linda Danvers', 'Evan McCulloch', 'Pieter Cross', 'Richard Tyler', 'Sanderson Hawkins', 'Robert Crane', 'Jason Blood',
    // heróis de verdade, mas menos conhecidos
    'Theodore Knight', 'William Glenmorgan', 'John Thunder', 'Ayla Ranzz', 'Jonathan Chambers', 'Sylvester Pemberton', 'Giovanni Zatara',
  ],
};
