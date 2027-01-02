// Times prontos, cada um com um tema e gente de franquias diferentes. O primeiro é o goleiro. Os nomes são os das listas
// do site (times.test.ts confere no catálogo); quem faltar, por lista que não carregou, é trocado por um sorteado.
export interface TimePronto { id: string; nome: string; lema: string; gente: readonly (readonly [fr: string, nome: string])[] }

export const TIMES_PRONTOS: readonly TimePronto[] = [
  { id: 'dragoes', nome: 'Dragões', lema: 'Ataque que cospe fogo', gente: [
    ['minecraft', 'Ender Dragon'], ['pokemon', 'Charizard'], ['ygo', 'Blue-Eyes White Dragon'], ['bakugan', 'Drago'], ['lol', 'Aurelion Sol'], ['zelda', 'Volvagia'],
    ['ff', 'Bahamut (FF III)'], ['pokemon', 'Rayquaza'], ['marvel', 'Fin Fang Foom'], ['lol', 'Smolder'], ['ygo', 'Red-Eyes Black Dragon'], ['bakugan', 'Titanium Dragonoid'],
  ] },
  { id: 'fogo', nome: 'Fogaréu', lema: 'Ninguém chega perto', gente: [
    ['zelda', 'King Dodongo'], ['pokemon', 'Blaziken'], ['digimon', 'Meramon'], ['marvel', 'Human Torch'], ['megaman', 'Fire Man'], ['minecraft', 'Blaze'],
    ['lol', 'Brand'], ['deadlock', 'Infernus'], ['jojo', "Magician's Red"], ['ff', 'Ifrit (FF IV)'], ['mario', 'Fire Bro'], ['dc', 'Firestorm'],
  ] },
  { id: 'gelo', nome: 'Zero Grau', lema: 'Sangue-frio até no pênalti', gente: [
    ['pokemon', 'Mamoswine'], ['smt', 'Jack Frost'], ['overwatch', 'Mei'], ['megaman', 'Ice Man'], ['minecraft', 'Snow Golem'], ['dc', 'Mister Freeze'],
    ['marvel', 'Iceman'], ['mario', 'Mr. Blizzard'], ['lol', 'Lissandra'], ['ff', 'Shiva (FF V)'], ['digimon', 'Yukidarumon'], ['jojo', 'White Album'],
  ] },
  { id: 'assombracao', nome: 'Assombração', lema: 'Some na marcação, aparece na área', gente: [
    ['mario', 'King Boo'], ['pokemon', 'Gengar'], ['digimon', 'Bakemon'], ['kamenrider', 'Kamen Rider Ghost'], ['zelda', 'Phantom Ganon'], ['overwatch', 'Reaper'],
    ['deadlock', 'Wraith'], ['minecraft', 'Ghast'], ['lol', 'Thresh'], ['dc', 'Deadman'], ['ygo', 'Ghost Ogre & Snow Rabbit'], ['persona', 'Thanatos'],
  ] },
  { id: 'brutamontes', nome: 'Brutamontes', lema: 'Dividida é com eles', gente: [
    ['pokemon', 'Snorlax'], ['dk', 'Donkey Kong'], ['marvel', 'Hulk'], ['overwatch', 'Reinhardt'], ['minecraft', 'Iron Golem'], ['lol', 'Volibear'],
    ['dc', 'Solomon Grundy'], ['mario', 'Bowser'], ['deadlock', 'Abrams'], ['pokemon', 'Machamp'], ['megaman', 'Guts Man'], ['zelda', 'Goron'],
  ] },
  { id: 'ligeirinhos', nome: 'Ligeirinhos', lema: 'Piscou, perdeu', gente: [
    ['lol', 'Rammus'], ['dc', 'Flash'], ['marvel', 'Quicksilver'], ['overwatch', 'Tracer'], ['megaman', 'Quick Man'], ['kamenrider', 'Kamen Rider Kabuto'],
    ['jojo', 'Made in Heaven'], ['pokemon', 'Jolteon'], ['brainrot', 'Tralalero Tralala'], ['dk', 'Expresso'], ['ff', 'Cactuar (FF VII)'], ['pokemon', 'Ninjask'],
  ] },
  { id: 'lata', nome: 'Lataria', lema: 'Cálculo perfeito, pé duro', gente: [
    ['lol', 'Blitzcrank'], ['megaman', 'Mega Man'], ['overwatch', 'Bastion'], ['digimon', 'Andromon'], ['dc', 'Cyborg'], ['marvel', 'Ultron'],
    ['ygo', 'Cyber Dragon'], ['pokemon', 'Metagross'], ['deadlock', 'Bebop'], ['zelda', 'Guardian'], ['bakugan', 'Robotallion'], ['marvel', 'Iron Man'],
  ] },
  { id: 'chefoes', nome: 'Chefões', lema: 'Última fase todo jogo', gente: [
    ['dk', 'King K. Rool'], ['zelda', 'Ganon'], ['marvel', 'Thanos'], ['dc', 'Darkseid'], ['megaman', 'Sigma'], ['smt', 'Lucifer'],
    ['minecraft', 'Wither'], ['digimon', 'Devimon'], ['pokemon', 'Mewtwo'], ['ff', 'Omega (FF V)'], ['jojo', 'The World'], ['lol', 'Veigar'],
  ] },
  { id: 'fofos', nome: 'Fofura FC', lema: 'Bonitinhos, mas dão carrinho', gente: [
    ['pokemon', 'Jigglypuff'], ['mario', 'Yoshi'], ['ygo', 'Kuriboh'], ['lol', 'Teemo'], ['digimon', 'Patamon'], ['minecraft', 'Axolotl'],
    ['marvel', 'Groot'], ['pokemon', 'Pikachu'], ['smt', 'Pixie'], ['ff', 'Moogle (FF XI)'], ['dc', 'Krypto'], ['mario', 'Toad'],
  ] },
  { id: 'varzea', nome: 'Várzea', lema: 'Ninguém treinou, todo mundo veio', gente: [
    ['brainrot', 'Brr Brr Patapim'], ['brainrot', 'Tung Tung Tung Sahur'], ['pokemon', 'Psyduck'], ['mario', 'Waluigi'], ['marvel', 'Howard the Duck'], ['zelda', 'Cucco'],
    ['digimon', 'Etemon'], ['overwatch', 'Roadhog'], ['lol', 'Kled'], ['dc', 'Bat-Mite'], ['brainrot', 'Chimpanzini Bananini'], ['ff', 'Ultros (FF VI)'],
  ] },
  { id: 'camisa10', nome: 'Camisa 10', lema: 'Só craque, cada um com seu ego', gente: [
    ['dc', 'Superman'], ['mario', 'Mario'], ['marvel', 'Spider-Man'], ['pokemon', 'Lucario'], ['digimon', 'Omegamon'], ['jojo', 'Star Platinum'],
    ['megaman', 'Zero'], ['ygo', 'Dark Magician'], ['kamenrider', 'Kamen Rider Decade'], ['overwatch', 'Genji'], ['lol', 'Yasuo'], ['persona', 'Izanagi'],
  ] },
  { id: 'rochedo', nome: 'Rochedo', lema: 'Retranca de verdade', gente: [
    ['bakugan', 'Gorem'], ['pokemon', 'Golem'], ['marvel', 'Thing'], ['lol', 'Malphite'], ['mario', 'Thwomp'], ['zelda', 'Darknut'],
    ['megaman', 'Metal Man'], ['dc', 'Metallo'], ['overwatch', 'Orisa'], ['ygo', 'Obelisk the Tormentor'], ['deadlock', 'Viscous'], ['ff', 'Iron Giant (FF V)'],
  ] },
];
export const timePronto = (id: string) => TIMES_PRONTOS.find(t => t.id === id);
