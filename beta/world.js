/* VueClub - world definition: geometry, zones, furniture, seats, interactables */
var W = 2600, H = 2400;
var WALLS = [
  [0,0,W,40],[0,0,40,1800],[W-40,0,40,1800],
  // facade (door gap x 1200-1400) + outdoor limits
  [0,1760,1200,100],[1400,1760,1200,100],[0,H-40,W,40],[0,1800,40,H-1800],[W-40,1800,40,H-1800],
  // bar
  [40,340,680,40],[720,40,40,340],
  // dj booth + speakers
  [1190,175,220,40],[1020,80,60,120],[1520,80,60,120],
  // vip
  [1880,40,40,260],[1880,420,40,220],[1920,600,640,40],
  // toilets block
  [1880,1160,680,40],[1880,1200,40,230],[1880,1570,40,190],
  [2120,1200,40,100],[2120,1400,40,80],[2120,1480,440,40],
  [2120,1520,40,80],[2120,1700,40,60],
  [2220,1200,10,90],[2300,1200,10,90],[2380,1200,10,90],[2460,1200,10,90],
  [2200,1440,260,30],
  [2220,1660,10,90],[2300,1660,10,90],[2380,1660,10,90],[2460,1660,10,90],
  [2200,1530,260,30],
  // furniture that blocks
  [2260,300,100,100],[2010,200,90,70],
  [200,1380,120,120],[500,1560,100,100],
  [1100,1500,60,60],[1440,1500,60,60]
];
var SOFAS = [
  {x:1960,y:70,w:200,h:60,ang:0,col:'#151515'},{x:2260,y:70,w:200,h:60,ang:0,col:'#1b1512'},
  {x:2480,y:200,w:50,h:200,ang:1,col:'#121416'},{x:1960,y:510,w:200,h:60,ang:0,col:'#151515'},
  {x:80,y:1560,w:200,h:60,ang:0,col:'#121416'},{x:80,y:1200,w:60,h:200,ang:1,col:'#1b1512'},
  {x:350,y:1200,w:200,h:60,ang:0,col:'#151515'},{x:900,y:1620,w:200,h:60,ang:0,col:'#1b1512'},
  {x:1500,y:1620,w:200,h:60,ang:0,col:'#121416'}
];
var SEATS = [];
SOFAS.forEach(function(s){
  var n = 3;
  for (var i=0;i<n;i++){
    if (s.ang===0) SEATS.push({x:s.x+s.w*(i+0.5)/n, y:s.y+s.h/2+ (s.y>800?-4:6), face: (s.y>800 ? -Math.PI/2 : Math.PI/2)});
    else SEATS.push({x:s.x+s.w/2+(s.x>1000?-6:6), y:s.y+s.h*(i+0.5)/n, face:(s.x>1000?Math.PI:0)});
  }
});
// push sofas as walls too (backs only; seats stay reachable from front)
SOFAS.forEach(function(s){
  if (s.ang===0) WALLS.push(s.y>800 ? [s.x,s.y+s.h-14,s.w,14] : [s.x,s.y,s.w,14]);
  else WALLS.push(s.x>1000 ? [s.x+s.w-14,s.y,14,s.h] : [s.x,s.y,14,s.h]);
});
var COLUMNS = [[770,760,80],[1750,770,80],[400,800,90],[760,1260,100],[1700,1260,100],[2120,780,90]];
COLUMNS.forEach(function(c){ WALLS.push([c[0],c[1],c[2],c[2]]); });
var DANCE = {x:900,y:420,w:800,h:680};
var STAGE = {x:1000,y:40,w:600,h:290};
var VIP = {x:1920,y:40,w:640,h:560};
var BAR = {x:40,y:340,w:680,h:40};
var DJPOS = {x:1300,y:140};
var DJFREE = {x:1300,y:270};
var BALL = {x:1300,y:760};
var SPAWN = {x:1300,y:1680};
var PLANTS = [[120,430],[1000,420],[1620,1100],[860,1100],[1840,700],[1840,1100],[2520,1130],[120,1100],[800,1700],[1750,1700]];
var TABLES = [[260,1440,60],[550,1610,50],[1130,1530,30],[1470,1530,30],[2055,235,0],[2310,350,0]];
var INTER = [
  {id:'bar',  rect:[40,380,680,40], range:90, label:'Commander une boisson (E)'},
  {id:'dj',   rect:[1190,215,220,40], range:60, label:'Prendre / quitter les platines (E)'},
  {id:'photo',rect:[1750,1650,70,90], range:70, label:'Photomaton (E)'},
  {id:'fog',  rect:[1620,330,40,40], range:80, label:'Machine à fumée (E)'},
  {id:'sink', rect:[2200,1440,260,30], range:50, label:'Se laver les mains (E)'},
  {id:'sink', rect:[2200,1530,260,30], range:50, label:'Se laver les mains (E)'},
  {id:'flyers', rect:[1010,1722,120,30], range:80, label:'Mur de flyers (E)'},
  {id:'dealer', rect:[1560,1722,100,30], range:80, label:'Parler au dealer fictif (E)'}
];
var DRINKS = [
  {e:'🍸',n:'Cocktail néon',p:20},{e:'🍺',n:'Bière',p:12},{e:'🥃',n:'Whisky',p:18},
  {e:'🧃',n:'Mocktail',p:10},{e:'🍾',n:'Champagne',p:50},{e:'🥤',n:'Soda',p:8}
];
var START_COINS = 100, COIN_NAME = 'Néons';
/* Videur : les n premieres reponses de chaque liste sont bonnes (n=1 par defaut), melangees a l'affichage. h = indice affiche si mauvaise reponse. A modifier librement. */
var QUIZ = [
  {q:'Combien font 12 x 3 ?',a:['36','33','38'],h:'Indice : 10 x 3 = 30, puis ajoute 2 x 3.'},
  {q:'Avant de trinquer, on dit quoi ?',a:['Santé !','Cheers !','Tchin !','Au revoir !','Bonne nuit !'],n:3,h:'Indice : un mot qui se dit en levant son verre.'},
  {q:'Le DJ passe un son que tu n\'aimes pas. Tu fais quoi ?',a:['Je danse quand même','Je vais au bar','Je discute avec les autres','Je crie sur le DJ'],n:3,h:'Indice : le club est fait pour s\'amuser, pas pour s\'énerver.'},
  {q:'Dans le club, on respecte les autres joueurs.',a:['Vrai, toujours','Oui, évidemment','Faux, c\'est la jungle'],n:2,h:'Indice : le videur aime les gens sympas.'},
  {q:'De quelle couleur brille un néon rose ?',a:['Rose','Magenta','Marron','Vert pomme'],n:2,h:'Indice : regarde les néons autour de toi.'},
  {q:'Quelle musique passe dans une boîte de nuit ?',a:['De la musique à danser','De la house','De la techno','Le bruit des tondeuses'],n:3,h:'Indice : on y danse toute la nuit.'}
];
var BOUNCER = {x:1300,y:1910};
var EMOTES = ['😂','😍','🔥','👏','🎉','😎','❤️','👋','🤘','😴','🥳','🙌'];
var COLORS = ['#ff2fd6','#00d0ff','#b026ff','#ff3b5c','#2dff7a','#ffd32a','#ff8a2a','#ffffff'];

/* Question du videur a l'entree: false = entree libre (file d'attente conservee). Mettre true pour reactiver le quiz. */
var QUIZ_ON = false;
