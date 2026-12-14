# MoodleUI — локальный клиент Moodle ПГУТИ

MoodleUI запускается целиком на твоём компьютере:

- React + Vite: `http://127.0.0.1:5173`
- Express API: `http://127.0.0.1:3000`
- Moodle: `https://moodle.psuti.ru`

Для локального использования не нужны Render, VPS, туннели, домен или публичный backend. Компьютер должен быть включён и подключён к интернету, пока ты работаешь с MoodleUI.

## Требования

- Windows 10/11, macOS или Linux
- Node.js 22.12 или новее
- Git (для клонирования репозитория)

## Установка

Клонируй репозиторий и установи backend-зависимости:

```bash
git clone https://github.com/Lipenko-Andrei/MoodleUI.git
cd MoodleUI
npm install
```

Установи frontend-зависимости:

```bash
cd frontend
npm install
cd ..
```

Создай локальный файл окружения.

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

macOS / Linux:

```bash
cp .env.example .env
```

Значения по умолчанию уже настроены для localhost. Важные параметры:

- `HOST=127.0.0.1` — backend доступен только на этом компьютере.
- `PORT=3000` — порт Express.
- `CORS_ORIGINS` — локальные адреса Vite.
- `SESSIONS_FILE=./sessions.json` — локальное хранение Moodle-токенов.

Для frontend отдельный `.env` создавать необязательно: `frontend/src/api.js` уже использует `http://127.0.0.1:3000` по умолчанию.

## Запуск одной командой

Из корневой директории проекта:

```bash
npm run dev
```

Команда одновременно запустит:

- backend на `http://127.0.0.1:3000`;
- frontend на `http://127.0.0.1:5173`.

Открой в браузере:

**http://127.0.0.1:5173**

Проверить API можно отдельно:

`http://127.0.0.1:3000/health`

Остановить оба процесса: `Ctrl+C` в терминале.

## Запуск по отдельности

Backend:

```bash
npm run dev:api
```

Frontend в другом терминале:

```bash
npm run dev:web
```

## Сессии и безопасность

- Пароль Moodle отправляется backend только для получения токена через `/login/token.php`; пароль не записывается в файл.
- Moodle-токены сохраняются в `sessions.json` в корне проекта.
- `sessions.json` и `.env` находятся в `.gitignore` — не добавляй их в Git.
- Backend слушает только `127.0.0.1`, поэтому не публикуется в локальную сеть или интернет.
- Не запускай Funnel, ngrok или другие туннели для этого режима.

Если нужно полностью завершить сессию, выйди из MoodleUI кнопкой «Выйти». Для удаления всех сохранённых серверных сессий можно остановить сервер и удалить локальный `sessions.json`.

## GitHub Pages

В локальном режиме GitHub используется только для хранения исходного кода. Workflow публикации Pages отключён, потому что публичный сайт не сможет обращаться к локальному API на твоём компьютере. При необходимости публичный frontend и удалённый backend можно будет настроить отдельно.

## Moodle API

Backend реализует:

- `POST /api/login` — получение Moodle mobile-app token;
- `GET /api/courses` — курсы пользователя и категории;
- `GET /api/courses/:id/files` — файлы курса и вложения заданий;
- `GET /api/download` — прокси скачивания сессии Moodle;
- `POST /api/logout` — удаление серверной сессии;
- `GET /health` — проверка работы API.

Доступность функций Moodle Web Services зависит от настроек портала и сервисов, разрешённых администратором.
