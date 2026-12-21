# AS-IS.md — Текущая архитектура crappyChristmas

> Статус: фактическое состояние на ветке `feat/visual-refresh`, коммит b9dda5f.
> Структура: модульная, исходный код в `src/`, точка входа — `index.html` с importmap.

## 1. Общий стек и способ доставки

- **Движок:** Three.js 0.165.0 (локальная копия в `vendor/three/build/three.module.js` + addons `vendor/three/examples/jsm/`).
- **Модули:** нативные ES Modules через `<script type="importmap">` + `<script type="module" src="./src/main.js">`. Без сборщика, без npm, без Vite.
- **Сервер:** статический хостинг. PHP-бэкенд `stats.php` опционален (таблица рекордов).
- **Хранение:** `localStorage` (офлайн-таблица рекордов, настройки, обучение). Онлайн-лидерборд через `stats.php` (SQLite или JSON-фолбэк с `flock`).
- **Сборка:** отсутствует. Открыт в браузере и работает (`python3 -m http.server` для локального запуска).

## 2. Структура репозитория

```
index.html          HTML + CSS + importmap + точка входа src/main.js
stats.php           серверная часть лидерборда (опционально)
.htaccess           защита каталога
manifest.webmanifest PWA-манифест
vendor/three/       Three.js 0.165.0 (локально)
src/
  main.js           игровой цикл, стрельба, оружие, камера, ассеты
  config.js         игровые константы (ETYPES, цвета, размеры)
  core/
    state.js        общий игровой стейт (фаза, волна, gameRunId)
  enemies/
    enemy.js        спрайты, визуал, HP-бары, телепортация, снаряды
    ai.js           преследование, атаки, рывок, ближний бой
    spawn.js        волны, очередь появления, босс-спавн
  combat/
    damage.js       урон игрока/врага, комбо
    effects.js      частицы, брызги, трупы, мини-карта
  engine/
    camera.js       камера
    renderer.js     рендерер, bloom, CRT, постпроцессинг
    scene.js        сцена, освещение, небо, зоновое освещение
    viewport.js     размеры viewport, детект мобил
  input/
    input.js        клавиатура, мышь, сенсорный джойстик, кнопки
  player/
    player.js       игрок, патроны, перезарядка
  progression/
    difficulty.js   сложности
    scoring.js      очки, статистика забега, пауза-таймер
    waves.js        переходы между волнами, зоны, перки
    perks.js        перки (реген, замедление)
  ui/
    hud.js          HUD: здоровье, патроны, счёт, миникарта, прицел
    princess.js     принцесса: спавн, удаление, речь, маркер
    leaderboard.js  локальная и онлайн-таблица рекордов, UI меню
    pause.js        пауза, настройки, выход в меню
    menu.js         сложность, полноэкранный режим, старт
  audio/
    audio.js        звуки, микширование
    sfx.js          звуковые эффекты
    music.js        процедуральная музыка
  perf.js           замер FPS (ключ ?perf)
services/
  storage.js        безопасный доступ к localStorage
  leaderboard.js    слой данных лидерборда (localStorage + stats.php)
textures/           PNG текстуры
sounds/             WAV звуки
```

## 3. Модули и зависимости

**`src/main.js`** — центральный координатор. Импортирует почти все подсистемы. Вызывает `updateSpawnQueue(dt)` и `updateWaveProgression()` каждый кадр.

**Циклические импорты:** `main.js ↔ ai.js` (через `losClear`), `main.js ↔ enemy.js` (через `losClear` и вражеские системы). Реализовано через ES Modules live bindings — работает корректно.

**Жизненный цикл Three.js:**
- `startGame()` — сброс всего состояния, очистка сцены, `spawnWave(1)`, фаза `play`
- `endGame()` / `winGame()` — фаза `dead`/`won`, оверлей, `clearSpawnQueue()`
- `pauseGame()` / `resumeGame()` — фаза `paused`, анимационный цикл остановлен/запущен
- `quitToMenu()` — фаза `menu`, `clearSpawnQueue()`, `bumpGameRun()`

## 4. Исправления (ветка feat/visual-refresh)

### 4.1 Управляемая очередь спавна (`src/enemies/spawn.js`)
- Заменены `setTimeout` на фрейм-очередь `updateSpawnQueue(dt)`.
- Пауза приостанавливает очередь, сохраняя `spawnTimer`.
- Возобновление продолжает с сохранённого состояния.
- Очистка при рестарте, выходе в меню, победе, поражении (`clearSpawnQueue()`).
- Защита от старых колбэков через `gameRunId` (`spawnRunId`).

### 4.2 Защита AI от нулевой дистанции (`src/enemies/ai.js`)
- Дистанционное движение стрелковых врагов защищено проверкой `dist > 0.05`.

### 4.3 Освобождение ресурсов принцессы (`src/ui/princess.js`)
- `resetPrincess()`.dispose() SpriteMaterial, RingGeometry, Ring Material.
- Общие текстуры `ENEMY_TEX` не освобождаются.

### 4.4 Точность стрельбы (`src/main.js`)
- Попадание по принцессе теперь учитывается в `runStats.hits`.

### 4.5 Таблица рекордов (`src/services/leaderboard.js`, `stats.php`)
- Корректный ранг при вставке в локальную таблицу (защита от -1).
- JSON-фолбэк stats.php: защита всей операции чтение–изменение–запись через `flock`.

## 5. Визуальные изменения

- CSS-переменные (`--xmas-*`) для цветов, шрифтов, радиуса, переходов.
- Фон меню: градиент, CSS-снежинки, светящиеся окна.
- Улучшенные кнопки меню (hover, focus, selected, дифф-стили).
- HUD: более читаемые полосы здоровья/брони, счёт, патроны, прицел, миникарта.
- Зоновое освещение с zone-specific fog и tint overlays (тюрьма, камера босса).
- Адаптация под мобильные orientation (портрет/ландшафт).
- Сохранён стиль: пиксельные текстуры, CRT, скан-линии, виньетка, сине-красная палитра.
