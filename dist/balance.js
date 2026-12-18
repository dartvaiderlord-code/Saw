// Баланс «Касба». Время — секунды, скорость — м/с, разброс — радианы.
// Урон по конечности в полном объёме списывается из HP только один раз.
export const BALANCE = {
  hp: 100,
  threshold: {la: 60, ra: 60, ll: 65, rl: 65},
  arms: {
    forcePistol: true,        // после потери руки доступен только пистолет
    reloadMultiplier: 1.65,
    spreadMultiplier: 1.5,
    disableBoth: true,       // нельзя стрелять без обеих рук
    recoilMultiplier: 1.33
  },
  // Отдача. Углы указаны в градусах, интервалы в секундах.
  // lift — подброс первого выстрела, climb — добавочный подброс за каждую
  // следующую пулю вплоть до ramp. side — горизонтальное отклонение.
  // ads — множитель при прицеливании. hold — пауза до начала возврата,
  // settle — время возврата, extra — его прибавка при длинной очереди.
  recoil: {
    maxPitch:39, maxYaw:9, moving:1.17, dispersion:.18,
    profiles:[
      {lift:1.64, climb:.095, ramp:4, side:.53, ads:.65, hold:.224, settle:.204, extra:.21},
      {lift:.82, climb:.086, ramp:8, side:.50, ads:.60, hold:.123, settle:.265, extra:.38},
      {lift:4.15, climb:0, ramp:1, side:.83, ads:.49, hold:.129, settle:.468, extra:0},
      {lift:1.04, climb:.068, ramp:11, side:.81, ads:.59, hold:.135, settle:.318, extra:.40},
      {lift:3.37, climb:0, ramp:1, side:1.07, ads:.69, hold:.138, settle:.427, extra:0},
      {lift:1.18, climb:.088, ramp:7, side:.72, ads:.61, hold:.134, settle:.274, extra:.36},
      {lift:2.86, climb:.102, ramp:3, side:.79, ads:.70, hold:.193, settle:.277, extra:.17},
      {lift:.52, climb:.039, ramp:7, side:.39, ads:.55, hold:.102, settle:.221, extra:.23},
      {lift:5.1, climb:0, ramp:1, side:.94, ads:.46, hold:.14, settle:.51, extra:0},
      {lift:2.2, climb:0, ramp:1, side:.53, ads:.66, hold:.14, settle:.41, extra:0},
      {lift:4.28, climb:.36, ramp:2, side:1.26, ads:.66, hold:.142, settle:.444, extra:.06}
    ]
  },
  weapons: [
    {name:'Искра', type:'Пистолет', price:0, rupture:false,
      mag:14, reserve:70, reload:1.35, rpm:300, head:64, body:28, arm:18, leg:20, spread:.019},
    {name:'Вектор', type:'Автомат', price:1800, rupture:true,
      mag:30, reserve:90, reload:2.1, rpm:660, head:100, body:36, arm:25, leg:27, spread:.030},
    {name:'Гранит', type:'Винтовка', price:3000, rupture:true,
      mag:5, reserve:20, reload:2.8, rpm:48, head:135, body:100, arm:70, leg:70, spread:.013},
    {name:'ПКМ', type:'Пулемёт', price:3900, rupture:true,
      mag:100, reserve:200, reload:5.6, rpm:650, head:125, body:46, arm:38, leg:35, spread:.041},
    // Урон М870 указан для каждой дробины. Одна гильза, одна отдача, девять лучей.
    {name:'М870', type:'Дробовик', price:1650, rupture:true, pellets:9, cone:.057, tube:true,
      mag:7, reserve:35, reload:.58, rpm:72, head:34, body:17, arm:13, leg:13, spread:.026},
    {name:'АКМ', type:'Автомат', price:2650, rupture:true,
      mag:30, reserve:90, reload:2.5, rpm:600, head:115, body:43, arm:32, leg:31, spread:.032},
    {name:'Револьвер .357', type:'Револьвер', price:1050, rupture:false,
      mag:6, reserve:36, reload:2.85, rpm:200, head:108, body:61, arm:45, leg:43, spread:.017},
    {name:'P90', type:'Пистолет-пулемёт', price:2150, rupture:false,
      mag:50, reserve:100, reload:2.35, rpm:900, head:79, body:25, arm:18, leg:19, spread:.024},
    {name:'Kar98k', type:'Карабин', price:0, rupture:true,
      mag:5, reserve:25, reload:3.75, rpm:42, head:198, body:112, arm:85, leg:82, spread:.009},
    {name:'РПГ-7', type:'Гранатомёт', price:0, rupture:true,
      mag:1, reserve:4, reload:3.6, rpm:24, head:198, body:170, arm:135, leg:135, spread:.026},
    {name:'Дуплет', type:'Двустволка', price:1450, rupture:true, pellets:10, cone:.101,
      mag:2, reserve:30, reload:2.65, rpm:265, head:42, body:24, arm:17, leg:17, spread:.031}
  ],
  // Начало и конец спада урона в метрах, затем доля урона за пределами.
  // Значения для пуль и дроби. Ракета рассчитывается отдельно.
  falloff:[
    [18,94,.48],[55,260,.66],[125,475,.84],[77,310,.73],[10,49,.19],
    [66,275,.7],[30,125,.57],[21,116,.43],[180,595,.82],null,[4,34,.12]
  ],
  // Очки прочности преграды за метр. Игровые значения для расчёта
  // потерь на входе и на пути внутри декораций.
  penetration:{power:[.31,.86,1.22,1.19,.25,1.04,.56,.58,1.38,0,.23],
    entry:.13, resistance:{wood:1,metal:3.1,concrete:4.7}, maxLayers:3},
  rocket:{speed:157,gravity:4.2,life:5,radius:8,damage:155},
  br:{players:64, planeHeight:438, planeSpeed:54, planeLength:1880,
    // Радиус следующего круга, ожидание, длительность сжатия, урон в секунду
    circles:[[885,102,107,1],[540,53,85,2],[310,44,67,3],[162,32,55,5],
             [77,27,42,7],[30,22,32,10],[0,20,39,16]]},
  timers: {buy:7, live:75, planted:27, end:4.5, plant:2.4, defuse:4, reset:4.5,
    dm:900, respawn:3, protection:1.5, pickup:18},
  dm:{players:16, pickupRadius:1.15, health:35, magazines:2},
  money: {start:4200, cap:9500, win:2600, loss:2100},
  speed: {run:4.7, walk:2.25, aim:2.7, bot:3.15, sprint:7.8},
  defuseRadius: 1.65
}

export const weapons = BALANCE.weapons
export const matchGuns=[0,1,2,3,4,5,6,7,10]
const ammunition=['9mm','556','762','762','12g','762','357','57','792','rocket','12g']
for(const [i,w] of weapons.entries())w.caliber=ammunition[i]

// Базовая вероятность скрытого обхода для каждого бота защиты по отдельности.
export const lurkerChance=.4
// Независимые варианты начала штурма в осаде. Время указано в секундах.
export const siegeOpening={
  interceptChance:.30,interceptMin:14,interceptMax:23,
  cautiousChance:.25,waitMin:5,waitMax:11
}
